// The ayat as they sound: for each word on the page, the units of Quran Lab's reference (model.reference) in each form a reader
// may give it. Theirs has more words than the page in 31 ayat: the letter names that open some suras, and بعد ما written as one.
import type { ReferenceWord } from './feedback.ts';

/** A word's units: read on from the word before and into the next one; stopped on; started from; and both. */
export interface Spoken {
	mid: number[];
	end: number[];
	start: number[];
	alone: number[];
}

const form = (w: ReferenceWord, start: string, end: string): number[] => {
	const fit = w.forms.filter(
		(f) => f.start === start && f.end === end && f.mode === (end === 'waqf' ? 'sukun' : 'plain') && !f.wajh,
	);
	return (fit.find((f) => !f.crossAyah) ?? fit[0] ?? w).units;
};

/** ref: the reference's words of an ayah; page: the same ayah's words as the page has them. Null when they cannot be matched. */
export function spoken(ref: ReferenceWord[], page: string[]): Spoken[] | null {
	const out: Spoken[] = [];
	let i = 0;
	for (const t of page) {
		let j = i + Math.max(1, t.split(/\s+/).filter((x) => /[\u0621-\u064a\u0671]/.test(x)).length); // a mark such as ۞ is no word
		while (j < ref.length && ref[j - 1].stoppableAfter === false) j++;
		const part = ref.slice(i, j);
		if (!part.length || j > ref.length) return null;
		const say = (start: string, end: string) =>
			part.flatMap((w, n) => form(w, n ? 'wasl' : start, n === part.length - 1 ? end : 'wasl'));
		out.push({
			mid: say('wasl', 'wasl'),
			end: say('wasl', 'waqf'),
			start: say('ibtida', 'wasl'),
			alone: say('ibtida', 'waqf'),
		});
		i = j;
	}
	return i === ref.length ? out : null;
}
