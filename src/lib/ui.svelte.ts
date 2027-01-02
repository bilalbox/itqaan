import type { AyahKey, Place } from './types.ts';

export const ui = $state({
	/** read: the bare page. review: murajaʿah, every word hidden. test: only the words that are easy to swap. */
	mode: 'read' as 'read' | 'review' | 'test',
	strip: false,
	/** the way to another juzʾ or ḥizb is raised, from this ayah */
	parts: null as AyahKey | null,
	/** at home: the search covers the mushaf */
	finding: false,
	/** what home was asked for, until it has opened: the list of suras, or to type at once. Otherwise only real keys are typed with. */
	wanted: null as 'suras' | 'typing' | null,
	tip: '',
	/** where the reader was before following a look-alike */
	trail: null as { p: number; k: AyahKey; w: number } | null,
	/** there is a revealed ayah on this page to hide again */
	canHide: false,
	/** the reader goes from word to word by keyboard */
	walking: false,
	/** a word that was peeked at, for a screen reader to say */
	peeked: '',
	/** visiting the mushaf from the Voice mode end list to look at a possible slip */
	inspecting: false,
	/** the reciter is being listened to in murājaʿah: letters and vowels in question are not marked before that is over */
	listening: false,
});

/** words pointed out after going to them: those of ayah k from `from` up to `to`. found: by searching */
export interface Arrival {
	k: AyahKey;
	from: number;
	to: number;
	found?: boolean;
}

/** Both plain, not reactive: paint.ts reads them and is told when they change. */
export const pointed: { at: Arrival | null } = { at: null };
/** An answer in the test. opts: the wordings in the order they were offered */
export interface Result {
	look: 'kept' | 'wrong';
	opts: Place[];
	picked: Place;
}
export const results = new Map<string, Result>(); // by ayah and look-alike

let timer: ReturnType<typeof setTimeout>;
export function showTip(text: string, ms: number) {
	ui.tip = text;
	clearTimeout(timer);
	timer = setTimeout(hideTip, ms);
}
export const hideTip = () => {
	ui.tip = '';
};
