// What is kept on the device, in the browser's storage. Every tab shares it, and so does the installed itqaan: a change is made to what
// was kept last, by whichever of them, and what another of them changed is taken in at once.

/** What is there, or undefined where storage is blocked: itqaan works then, and forgets. */
function stored(key: string): string | null | undefined {
	try {
		return localStorage.getItem(key);
	} catch {
		return undefined;
	}
}

export class Kept<T> {
	#key: string;
	#read: (text: string | null) => T;
	#pack: (now: T) => unknown;
	#now: T;
	/** what was in the storage when it was last looked at */
	#text: string | null | undefined;
	#told = new Set<() => void>();

	/** read: makes sense of what was kept, whatever that is, null for nothing. pack: what to keep of it, if not all of it as it is. */
	constructor(key: string, read: (text: string | null) => T, pack: (now: T) => unknown = (now) => now) {
		this.#key = key;
		this.#read = read;
		this.#pack = pack;
		this.#text = stored(key);
		this.#now = $state.raw(read(this.#text ?? null));
		globalThis.addEventListener?.('storage', this.heed);
	}
	/** Never changed in place: see change(). */
	get now(): T {
		return this.#now;
	}
	/** Changes what is kept. f is given it as it was kept last, here or in another tab, and gives it back changed, or as it is. */
	change(f: (now: T) => T) {
		this.#look();
		const next = f(this.#now);
		if (next === this.#now) return;
		this.#now = next;
		const text = JSON.stringify(this.#pack(next) ?? null);
		try {
			localStorage.setItem(this.#key, text);
			this.#text = text;
		} catch {} // it is still so here, until itqaan is closed
	}
	/** Told when another tab has changed it. */
	onTaken(f: () => void) {
		this.#told.add(f);
	}
	/** The storage was changed elsewhere. key: null when all of it was cleared. */
	heed = ({ key }: Pick<StorageEvent, 'key'>) => {
		if ((key === this.#key || key === null) && this.#look()) for (const f of this.#told) f();
	};
	/** Takes in what is there now, not what an event says: that may be older than a change made here since. Says whether it is new. */
	#look(): boolean {
		const text = stored(this.#key);
		if (text === undefined || text === this.#text) return false;
		this.#text = text;
		this.#now = this.#read(text);
		return true;
	}
}
