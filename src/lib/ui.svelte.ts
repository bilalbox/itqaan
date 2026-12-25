import type { AyahKey } from './types.ts';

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

/** Plain, not reactive: paint.ts reads it and is told when it changes. */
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
