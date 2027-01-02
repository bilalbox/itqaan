// Recitations as they begin, go on and are over, in murājaʿah and in Voice mode: the pages one leads through, the last words that
// are still being judged when it is over, its passes, and when the reader is asked how it went. Each keeps what was said in it: words
// judged late count for the recitation they were said in, even if another has begun.
import { ayahSize, ayatOf } from './data.ts';
import { passesIn } from './passes.ts';
import { planning } from './planning.svelte.ts';
import { Recitation } from './recitation.ts';
import type { AyahKey } from './types.ts';
import { weak } from './weak.svelte.ts';

/** ms after Done in which the question may still come by itself. Later, the reader has gone on to something else. */
export const PROMPT = 3000;

/** Asks how it went once a recitation is over. */
export interface Asking {
	/** it was begun from the plan, and the reader goes back there once they have answered */
	back: boolean;
	/** may the question still come up by itself? Asked if it had to wait for the last words to be judged. */
	free(): boolean;
}

class Reciting {
	#changes = new Set<(ks?: Iterable<AyahKey>) => void>();
	#moves = new Set<() => void>();
	#now = this.#fresh();
	#route: readonly number[] | null = null;
	/** the recitations of which something is still being judged, and how many takes that is */
	#judging = new Map<Recitation, number>();
	/** what is to be done once the last take of one that is over has been judged */
	#over = new Map<Recitation, () => void>();
	/** the page is hidden, and may never be seen again */
	#hidden = false;

	/** The one going on. Between two of them, one in which nothing has been said. */
	get now(): Recitation {
		return this.#now;
	}
	/** The pages it goes through, if it was begun from the plan. */
	get route(): readonly number[] | null {
		return this.#route;
	}
	/** Told when what a page shows may have changed: in these ayat, or anywhere if none are named. */
	onChange(f: (ks?: Iterable<AyahKey>) => void) {
		this.#changes.add(f);
	}
	/** Told when the reader has revealed, hidden or moved on by hand: not when words were heard. */
	onMove(f: () => void) {
		this.#moves.add(f);
	}

	#fresh(): Recitation {
		return new Recitation(weak, ayahSize, {
			changed: (ks) => {
				for (const f of this.#changes) f(ks);
			},
			moved: () => {
				for (const f of this.#moves) f();
			},
		});
	}
	/** A recitation begins, and the one before it is over. */
	begin(route: readonly number[] | null = null): Recitation {
		this.end();
		this.#route = route;
		return this.#now;
	}
	/** The recitation is over. Its passes are recorded once all that was said in it has been judged. */
	end(ask?: Asking) {
		const was = this.#now;
		const at = performance.now();
		this.#now = this.#fresh();
		this.#route = null;
		for (const f of this.#changes) f();
		if (!this.#judging.has(was)) {
			this.#record(was);
			if (ask) planning.ask(ask.back);
			return;
		}
		this.#over.set(was, () => {
			this.#record(was);
			if (ask && performance.now() - at <= PROMPT && ask.free()) planning.ask(ask.back);
		});
	}
	/** Listening has stopped, and what was said last is still being judged. It belongs to the recitation going on. */
	judges(last: Promise<unknown>) {
		const r = this.#now;
		this.#judging.set(r, (this.#judging.get(r) ?? 0) + 1);
		void last.finally(() => {
			const left = this.#judging.get(r)! - 1;
			if (left) this.#judging.set(r, left);
			else this.#judging.delete(r);
			const over = left ? undefined : this.#over.get(r);
			if (over) {
				this.#over.delete(r);
				over();
			} else if (this.#hidden) this.#secure();
		});
	}
	#record(r: Recitation) {
		planning.goesOn();
		planning.wait(passesIn(r));
		if (this.#hidden) this.#secure();
	}

	/** The page is hidden: what has been recited so far is not to be lost with it. */
	hidden() {
		this.#hidden = true;
		this.#secure();
	}
	/** It is seen again. */
	seen() {
		this.#hidden = false;
		planning.goesOn();
	}
	#secure() {
		planning.secure([...this.#over.keys(), this.#now].flatMap((r) => passesIn(r)));
	}

	/** Where + leads from these pages: the next one of the route that is still hidden, or null when there is none. */
	after(open: readonly number[]): number | null {
		const route = this.#route ?? [];
		const left = (p: number) => !open.includes(p) && !ayatOf(p).every(this.#now.isShown);
		const at = Math.max(...open.map((p) => route.indexOf(p)));
		return route.slice(at + 1).find(left) ?? route.find(left) ?? null;
	}
}
export const reciting = new Reciting();
