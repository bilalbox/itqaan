// The record of passes: when each page was last recited from memory, how that is known, and how firm it was. It is about pages the
// reader has memorised; which of them are due is worked out in plan.ts. Nothing here draws, or keeps anything by itself.
import { ayatOf, mushafIndex, pageOfAyah } from './data.ts';
import type { Misses, Recalled, Recitation } from './recitation.ts';
import type { AyahKey, MushafIndex } from './types.ts';

/** How firm the reader calls a page: itqaan may suggest it, and the reader decides. */
export type Firmness = 'firm' | 'shaky' | 'weak';
/** How a pass is known: heard, revealed by hand, or told by the reader, who recited in ṣalāh or to a teacher. */
export type How = Recalled | 'elsewhere';
/** A day, counted from 1 January 1970 on the reader's own calendar. */
export type Day = number;
export interface Pass {
	day: Day;
	how: How;
	firmness: Firmness;
}
export interface PageRecord {
	/** what the last pass, or the setup, said of it */
	firmness: Firmness;
	/** of a weak page: how many of its early returns it has come through, and the day of the next. Absent in the rotation alone. */
	back?: { step: number; due: Day };
	/** the latest passes, oldest first */
	passes: Pass[];
}
/** The pages the reader has memorised. */
export type Pages = Record<number, PageRecord>;
/** A page recited from memory, and what was missed on it. It is a pass once the reader has said how firm it was. */
export interface Recited {
	p: number;
	how: How;
	misses: Misses;
}

/** A weak page returns this many days after a pass, one after the other, and is then back in the rotation. A first choice, not measured. */
export const RETURNS = [1, 3, 7] as const;
/** how many passes of a page are kept */
export const KEPT = 12;

export const dayOf = (d: Date): Day => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5;
export const lastPass = (x: PageRecord): Pass | undefined => x.passes.at(-1);
/** What a page is marked as: weak until it is back in the rotation, however well it went last. */
export const markOf = (x: PageRecord): Firmness => (x.back ? 'weak' : x.firmness);

/** The pages of a recitation of which every ayah was recited from memory. */
export function passesIn(
	r: Pick<Recitation, 'allRecalled' | 'recalled' | 'misses'>,
	idx: MushafIndex = mushafIndex(),
): Recited[] {
	const out: Recited[] = [];
	for (const p of new Set(r.allRecalled().map((k: AyahKey) => pageOfAyah(k, idx)))) {
		const ks = ayatOf(p, idx);
		if (!ks.every(r.recalled)) continue;
		out.push({ p, how: ks.some((k) => r.recalled(k) === 'heard') ? 'heard' : 'hand', misses: r.misses(ks) });
	}
	return out;
}

/** Pages recited on a day, waiting for the reader to say how firm they were. */
export type Waiting = Recited & { day: Day };
/** Adds more to those that wait. A page recited twice is asked about once, with all that was missed on it. */
export function waitingWith(waiting: readonly Waiting[], more: readonly Waiting[]): Waiting[] {
	const out = new Map(waiting.map((x) => [x.p, x]));
	for (const x of more) {
		const had = out.get(x.p)?.misses ?? { peeks: 0, words: 0, sounds: 0 };
		const { peeks, words, sounds } = x.misses;
		out.set(x.p, {
			...x,
			misses: { peeks: had.peeks + peeks, words: had.words + words, sounds: had.sounds + sounds },
		});
	}
	return [...out.values()];
}
export function readWaiting(text: string | null, last: number): Waiting[] {
	let kept: unknown;
	try {
		kept = JSON.parse(text ?? '[]');
	} catch {}
	if (!Array.isArray(kept)) return [];
	const count = (v: unknown) => (Number.isInteger(v) && Number(v) > 0 ? Number(v) : 0);
	return kept.flatMap((x): Waiting[] => {
		if (!x || !Number.isInteger(x.p) || x.p < 1 || x.p > last || !isDay(x.day) || !HOWS.includes(x.how))
			return [];
		const m = x.misses ?? {};
		const misses = { peeks: count(m.peeks), words: count(m.words), sounds: count(m.sounds) };
		return [{ p: x.p, day: x.day, how: x.how, misses }];
	});
}

/**
 * What to suggest for a page: from what the reader asked for alone. Possible slips are not counted before it is measured, on correct
 * recitation of whole pages, how often they would have a firm page called shaky.
 */
export function suggest({ peeks }: Misses): Firmness {
	return peeks > 4 ? 'weak' : peeks > 1 ? 'shaky' : 'firm';
}

/** A page as it is once this pass is added to it. */
export function withPass(x: PageRecord, pass: Pass): PageRecord {
	const { day, firmness } = pass;
	const next: PageRecord = { firmness, passes: [...x.passes, pass].slice(-KEPT) };
	const back = x.back;
	if (firmness === 'weak') next.back = { step: 0, due: day + RETURNS[0] };
	else if (back) {
		if (firmness === 'shaky') next.back = { step: back.step, due: day + RETURNS[back.step] };
		else if (day < back.due)
			next.back = back; // recited again before its day: it is still to be recalled on another
		else if (back.step + 1 < RETURNS.length)
			next.back = { step: back.step + 1, due: day + RETURNS[back.step + 1] };
	}
	return next;
}

const FIRMNESS: readonly Firmness[] = ['firm', 'shaky', 'weak'];
const HOWS: readonly How[] = ['heard', 'hand', 'elsewhere'];
const isDay = (v: unknown): v is Day => Number.isInteger(v) && Number(v) >= 0;

type KeptPass = [day: Day, how: number, firmness: number];
type KeptPage = [firmness: number, back: [step: number, due: Day] | 0, passes: KeptPass[]];
/** The pages as they are kept: short, since there may be 604 with 12 passes each. */
export const packPages = (pages: Pages): Record<string, KeptPage> =>
	Object.fromEntries(
		Object.entries(pages).map(([p, x]): [string, KeptPage] => [
			p,
			[
				FIRMNESS.indexOf(x.firmness),
				x.back ? [x.back.step, x.back.due] : 0,
				x.passes.map((o): KeptPass => [o.day, HOWS.indexOf(o.how), FIRMNESS.indexOf(o.firmness)]),
			],
		]),
	);
/** What can be made sense of in what was kept. */
export function readPages(kept: unknown, last: number): Pages {
	const out: Pages = {};
	if (!kept || typeof kept !== 'object') return out;
	for (const [key, v] of Object.entries(kept)) {
		const p = Number(key);
		if (!Number.isInteger(p) || p < 1 || p > last || !Array.isArray(v)) continue;
		const firmness = FIRMNESS[v[0]];
		if (!firmness) continue;
		const passes = (Array.isArray(v[2]) ? v[2] : []).flatMap((o): Pass[] => {
			if (!Array.isArray(o) || !isDay(o[0]) || !HOWS[o[1]] || !FIRMNESS[o[2]]) return [];
			return [{ day: o[0], how: HOWS[o[1]], firmness: FIRMNESS[o[2]] }];
		});
		out[p] = { firmness, passes: passes.slice(-KEPT) };
		if (Array.isArray(v[1]) && RETURNS[v[1][0]] && isDay(v[1][1]))
			out[p].back = { step: v[1][0], due: v[1][1] };
	}
	return out;
}
