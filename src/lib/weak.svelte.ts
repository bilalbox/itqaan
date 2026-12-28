// Words the reader keeps missing. A peek or a wrong answer strengthens the mark; getting the word right without help weakens
// it, at most once in a recitation.
import { Kept } from './kept.svelte.ts';
import type { AyahKey, WordId } from './types.ts';

/** [strength 1 to 3, times missed, day of the last miss] */
export type Mark = readonly [level: number, times: number, day: string];
const KEY = 'itqaan-weak-words';

type Marks = Readonly<Record<WordId, Mark>>;
export function readMarks(text: string | null): Marks {
	const out: Record<WordId, Mark> = {};
	try {
		for (const [k, v] of Object.entries<unknown>(JSON.parse(text ?? '{}') ?? {}))
			if (/^\d+:\d+\/\d+$/.test(k) && Array.isArray(v) && v[0] >= 1 && v[0] <= 3)
				out[k] = [Math.trunc(v[0]), Math.trunc(v[1]) || 1, String(v[2] ?? '')];
	} catch {}
	return out;
}

export class Weak {
	#kept = new Kept(KEY, readMarks);
	count = $derived(Object.keys(this.marks).length);

	get marks(): Marks {
		return this.#kept.now;
	}
	/** Told when another tab has changed them. */
	onTaken(f: () => void) {
		this.#kept.onTaken(f);
	}
	/** counted: the words that were missed or known before in the same recitation. Returns what changed: nothing, something, or the very first mark. */
	missed(k: AyahKey, ws: number[], counted: Set<WordId>): 'no' | 'yes' | 'first' {
		const first = !this.count;
		if (!ws.length) return 'no';
		const ids = ws.map((w) => `${k}/${w}`);
		for (const id of ids) counted.add(id);
		const today = new Date().toLocaleDateString('en-CA');
		this.#change(ids, ([level, times] = [0, 0, '']) => [Math.min(3, level + 1), times + 1, today]);
		return first ? 'first' : 'yes';
	}
	gotRight(k: AyahKey, ws: number[], counted: Set<WordId>): boolean {
		const ids = ws.map((w) => `${k}/${w}`).filter((id) => this.marks[id] && !counted.has(id));
		for (const id of ids) counted.add(id);
		this.#change(ids, (m) => (m && m[0] > 1 ? [m[0] - 1, m[1], m[2]] : undefined));
		return ids.length > 0;
	}
	/** Puts these marks back as they were: undefined where there was none. */
	restore(was: ReadonlyMap<WordId, Mark | undefined>) {
		this.#change(was.keys(), (_, id) => was.get(id));
	}
	forget(id: WordId) {
		this.#change([id], () => undefined);
	}
	get(id: WordId): Mark | undefined {
		return this.marks[id];
	}
	clear() {
		this.#kept.change(() => ({}));
	}
	#change(ids: Iterable<WordId>, f: (was: Mark | undefined, id: WordId) => Mark | undefined) {
		const all = [...ids];
		if (!all.length) return;
		this.#kept.change((last) => {
			const next: Record<WordId, Mark> = { ...last };
			for (const id of all) {
				const mark = f(next[id], id);
				if (mark) next[id] = mark;
				else delete next[id];
			}
			return next;
		});
	}
}
export const weak = new Weak();
