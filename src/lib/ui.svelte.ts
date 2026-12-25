import type { AyahKey, WordId } from './types.ts';
import type { Mark } from './weak.svelte.ts';

/** A slip that may have been heard, and what to restore if the reader says it was not one. */
export interface Check {
	/** a look-alike wording that was heard instead */
	alt?: string;
	vowel?: { heard: string; was: string };
	prev: { id: WordId; mark: Mark | undefined; tried: boolean }[];
}

export const ui = $state({
	/** read: the bare page. review: murajaʿah, every word hidden. test: only the words that are easy to swap. */
	mode: 'read' as 'read' | 'review' | 'test',
	strip: false,
	/** the search is open */
	finding: false,
	tip: '',
	/** where the reader was before following a look-alike */
	trail: null as { p: number; k: AyahKey; w: number } | null,
	/** there is a revealed ayah on this page to hide again */
	canHide: false,
});

/** What the page shows of each word. Plain, not reactive: paint.ts reads them and is told when they change. */
export const shown = new Set<AyahKey>(); // ayat revealed
export const said = new Set<WordId>(); // words recited, in ayat not yet revealed
export const checks = new Map<WordId, Check>();
export const results = new Map<string, 'kept' | 'slip'>(); // answers in the test, by ayah and look-alike

let timer: ReturnType<typeof setTimeout>;
export function showTip(text: string, ms: number) {
	ui.tip = text;
	clearTimeout(timer);
	timer = setTimeout(hideTip, ms);
}
export const hideTip = () => {
	ui.tip = '';
};
