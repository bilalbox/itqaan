import type { AyahKey } from './types.ts';

export type Qari = 'akhdar' | 'husary' | 'hudhaify' | 'shuraim' | 'saber';
/** Whose recordings can be played. at: where EveryAyah has them ayah by ayah; null: it has not. mb: how much his whole suras are. */
export const QARIS: readonly { id: Qari; at: string | null; mb: number }[] = [
	{ id: 'akhdar', at: 'Ibrahim_Akhdar_32kbps', mb: 494 },
	{ id: 'husary', at: 'Husary_64kbps', mb: 662 },
	{ id: 'hudhaify', at: 'Hudhaify_64kbps', mb: 444 },
	{ id: 'shuraim', at: 'Saood_ash-Shuraym_64kbps', mb: 286 },
	{ id: 'saber', at: null, mb: 451 }, // with qasr al-munfasil
];
/** has he recordings of single ayat too? */
export const byAyah = (qari: Qari) => QARIS.some((x) => x.id === qari && x.at);
/** the one ayah that everyayah.com answered 404 for, and www.everyayah.com did not (2026-12-27) */
const onWww = (qari: Qari, k: AyahKey) => qari === 'shuraim' && k === '4:31';
export const fileOf = (qari: Qari, k: AyahKey) => {
	const [s, a] = k.split(':');
	return `https://${onWww(qari, k) ? 'www.' : ''}everyayah.com/data/${QARIS.find((x) => x.id === qari)!.at}/${s.padStart(3, '0')}${a.padStart(3, '0')}.mp3`;
};
export const BASMALA: AyahKey = '1:1';
/** said before the first ayah of a sura, except where it is that ayah, and before al-Tawba */
export const opens = (k: AyahKey) => k.endsWith(':1') && k !== '1:1' && k !== '9:1';

/** The word being said at a time, from when each begins and ends; -1 before the first. */
export function wordAt(times: number[], at: number): number {
	let i = -1;
	while (2 * (i + 1) < times.length && times[2 * (i + 1)] <= at) i++;
	return i;
}

/** the signs of a place to stop, but not the one that forbids it */
const WAQF = /[\u06D6\u06D7\u06D8\u06DA\u06DB]/;
/**
 * Where an Ask me opening ends: the first stopping sign at or after the fourth word, or the last word if there is none.
 */
export function openingEnd(words: string[]): number {
	const stop = words.findIndex((x, i) => i >= 3 && WAQF.test(x));
	return stop < 0 ? Math.max(0, words.length - 1) : stop;
}
/**
 * Where to begin reciting so that word i is understood, as whoever corrects a reader does: after the last waqf, or from the
 * start of the ayah, when that is 2 to 5 words back, and otherwise 3 words back.
 */
export function leadIn(words: string[], i: number): number {
	for (let from = i - 2; from >= Math.max(0, i - 5); from--)
		if (from === 0 || WAQF.test(words[from - 1])) return from;
	return Math.max(0, i - 3);
}

/** words of an ayah, from one to another, both counted */
export interface Span {
	k: AyahKey;
	from: number;
	to: number;
}

/** What is recited for the slips of one ayah, in order: with words to lead into each, and those that would run together as one. */
export function phrases(spans: Span[], words: string[]): Span[] {
	const out: Span[] = [];
	for (const { k, from, to } of spans) {
		const lead = leadIn(words, from);
		const last = out.at(-1);
		if (last && lead <= last.to + 1) last.to = Math.max(last.to, to);
		else out.push({ k, from: lead, to });
	}
	return out;
}
