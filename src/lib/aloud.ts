// The page for whoever cannot see it or goes by keyboard, as plain data. The fonts of the mushaf write each word with a sign of their own
// that says nothing when it is read out: this is what is read instead.
import type { AyahKey, PageData } from './types.ts';

/** what stands over a sura, as the mushaf writes it */
export const BASMALA_TEXT = 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ';

export type Passage = { kind: 'sura'; sura: number } | { kind: 'basmala' } | { kind: 'ayah'; k: AyahKey };

/** What a page holds, in the order it is read. */
export function passages(d: Pick<PageData, 'heads' | 'lines'>): Passage[] {
	const out: Passage[] = [];
	const seen = new Set<AyahKey>();
	for (let n = 1; n <= 15; n++) {
		const head = d.heads[n];
		if (head) out.push(head[0] === 'sura' ? { kind: 'sura', sura: head[1] } : { kind: 'basmala' });
		for (const [, k] of d.lines[n] ?? []) {
			if (seen.has(k)) continue;
			seen.add(k);
			out.push({ kind: 'ayah', k });
		}
	}
	return out;
}

/** The words of an ayah as they may be read out: those in a row together, and null for any number in a row that are hidden. */
export function readable(words: readonly string[], hidden: (i: number) => boolean): (string | null)[] {
	const out: (string | null)[] = [];
	let open = false; // the last of them is words, and more may follow
	words.forEach((w, i) => {
		if (hidden(i)) {
			if (out.at(-1) !== null || !out.length) out.push(null);
			open = false;
		} else if (open) out[out.length - 1] += ` ${w}`;
		else {
			out.push(w);
			open = true;
		}
	});
	return out;
}

/** Where a word stands: its line, and its middle from the left. */
export interface Stand {
	line: number;
	x: number;
}
/** The word an arrow leads to from word `at`, or null when it leads off the page. Left is onward, as the page is read. */
export function toward(key: string, words: readonly Stand[], at: number): number | null {
	if (key === 'Home') return 0;
	if (key === 'End') return words.length - 1;
	if (key === 'ArrowLeft') return at + 1 < words.length ? at + 1 : null;
	if (key === 'ArrowRight') return at > 0 ? at - 1 : null;
	const from = words[at];
	const line = from.line + (key === 'ArrowDown' ? 1 : -1);
	let best: number | null = null;
	words.forEach((w, i) => {
		if (w.line !== line) return;
		if (best === null || Math.abs(w.x - from.x) < Math.abs(words[best].x - from.x)) best = i;
	});
	return best;
}
