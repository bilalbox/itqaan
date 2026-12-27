// Words the reader keeps missing. A peek or a wrong answer strengthens the mark; getting the word right without help weakens
// it, at most once a session.
import { store, stored } from './prefs.svelte.ts';
import type { AyahKey, WordId } from './types.ts';

/** [strength 1 to 3, times missed, day of the last miss] */
export type Mark = [number, number, string];
const KEY = 'itqaan-weak-words';

export function readMarks(text: string | null): Record<WordId, Mark> {
	const out: Record<WordId, Mark> = {};
	try {
		for (const [k, v] of Object.entries<unknown>(JSON.parse(text ?? '{}') ?? {}))
			if (/^\d+:\d+\/\d+$/.test(k) && Array.isArray(v) && v[0] >= 1 && v[0] <= 3)
				out[k] = [Math.trunc(v[0]), Math.trunc(v[1]) || 1, String(v[2] ?? '')];
	} catch {}
	return out;
}

export class Weak {
	marks = $state(readMarks(stored(KEY)));
	count = $derived(Object.keys(this.marks).length);
	/** already moved up or down this session */
	#touched = new Set<WordId>();

	newSession() {
		this.#touched.clear();
	}
	/** Returns what changed: nothing, something, or the very first mark. */
	missed(k: AyahKey, ws: number[]): 'no' | 'yes' | 'first' {
		const first = !this.count;
		let any = false;
		for (const w of ws) {
			const id = `${k}/${w}`;
			this.#touched.add(id);
			any = true;
			const [level, times] = this.marks[id] ?? [0, 0];
			this.marks[id] = [Math.min(3, level + 1), times + 1, new Date().toLocaleDateString('en-CA')];
		}
		if (any) this.keep();
		return !any ? 'no' : first ? 'first' : 'yes';
	}
	gotRight(k: AyahKey, ws: number[]): boolean {
		let any = false;
		for (const w of ws) {
			const id = `${k}/${w}`;
			const mark = this.marks[id];
			if (!mark || this.#touched.has(id)) continue;
			this.#touched.add(id);
			any = true;
			if (--mark[0] < 1) delete this.marks[id];
		}
		if (any) this.keep();
		return any;
	}
	set(id: WordId, mark: Mark | undefined) {
		if (mark) this.marks[id] = mark;
		else delete this.marks[id];
	}
	get(id: WordId): Mark | undefined {
		const m = this.marks[id];
		return m && [m[0], m[1], m[2]];
	}
	clear() {
		this.marks = {};
		this.keep();
	}
	/** Another tab, or the installed itqaan, changed what is kept: that is what counts, or saving would undo it. Says whether it did. */
	heed({ key, newValue }: Pick<StorageEvent, 'key' | 'newValue'>): boolean {
		if (key !== KEY && key !== null) return false; // null: everything was cleared
		this.marks = readMarks(newValue);
		return true;
	}
	keep() {
		store(KEY, this.marks);
	}
}
export const weak = new Weak();
