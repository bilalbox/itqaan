// SPDX-License-Identifier: LicenseRef-NPL-1.3 (LICENSES/NPL-1.3.txt): it builds on feedback.ts, which follows Quran Lab's documentation.
// What to look at in a take, once it has ended: words that may have been left out or said as in a look-alike ayah, then vowels
// and letters inside the words that were said. It first settles what was recited (the reading closest to what was heard, with
// stops, repeats and gaps), then runs the documented engine on that reading.
// Left-out words and look-alikes are this app's own addition to that engine. How often they are wrong: research/recitation.
import { type Calibration, check, type Heads, likelihood } from './feedback.ts';
import type { Heard, Swap, Word } from './follower.ts';

/** How much likelier, in nats, the take has to be with a word left out, or another wording said, than with the text as it is. */
export const MARGIN = { skip: 6, swap: 3 };
/** The shortest silence, in frames, that is a stop. */
const PAUSE = 5;
/** The checks of the engine that are shown. */
export const SHOW = ['vowel_sub', 'vowel_del', 'vowel_ins', 'cons_del'];

/** Words count from the start of the text the follower was given. */
export type Slip =
	| { type: 'skip'; i: number }
	| { type: 'swap'; i: number; n: number; alt: string }
	/** units: how the whole word should have sounded; at: where in them the place is */
	| { type: 'sound'; i: number; cls: string; was: number[]; heard: number[]; units: number[]; at: number };

interface Piece {
	units: number[];
	/** the word; -1 for another ayah's wording, or a false start */
	i: number;
	/** for another ayah's wording: the word it stands in place of */
	at?: number;
	/** which of the words heard it is; none for a word the follower passed over */
	h?: number;
	/** said as it is at a stop */
	stop?: boolean;
}

export function judge({
	heads,
	heard,
	words,
	swaps,
	from,
	paused,
	stray,
	calibration,
	context,
	show = SHOW,
	margin = MARGIN,
}: {
	heads: Heads;
	heard: Heard[];
	words: Word[];
	swaps: Swap[];
	/** the word the take should begin with, when the reader is going on from the one before */
	from?: number;
	/** the reader stopped by themselves, and was not cut off */
	paused?: boolean;
	/** something else was said after the last word heard */
	stray?: boolean;
	calibration: Calibration;
	context: string;
	show?: string[];
	margin?: typeof MARGIN;
}): Slip[] {
	const out: Slip[] = [];
	if (!heard.length) return out;
	const flat = (ps: Piece[]) => ps.flatMap((p) => p.units);
	const better = (a: Piece[], b: Piece[]) =>
		likelihood(heads.log_probs, flat(a)) - likelihood(heads.log_probs, flat(b));
	let said: Piece[] = heard.map((h, n) => {
		if (h.type === 'swap') return { units: h.units, i: -1, at: h.i, h: n };
		// a word sounds as it does at a stop, or after one, only where a pause was heard: otherwise its ending was dropped
		const { mid, end, start, alone } = words[h.i].say;
		const opens = !n || h.t0 - heard[n - 1].t1 >= PAUSE;
		const closes = n === heard.length - 1 || heard[n + 1].t0 - h.t1 >= PAUSE;
		const may = [
			mid,
			...(closes ? [end] : []),
			...(opens ? [start] : []),
			...(opens && closes ? [alone] : []),
		];
		const units = may.find((u) => u.join() === h.units.join()) ?? mid;
		return { units, i: h.i, h: n, stop: units === end || units === alone };
	});

	// another ayah's wording: is it likelier than this one's?
	for (let n = heard.length - 1; n >= 0; n--) {
		const h = heard[n];
		if (h.type !== 'swap') continue;
		const own = Array.from({ length: h.n }, (_, d) => ({ units: words[h.i + d].say.mid, i: h.i + d }));
		const text = [...said.slice(0, n), ...own, ...said.slice(n + 1)];
		if (better(said, text) <= margin.swap) said = text;
		else if (!own.every((p) => heard.slice(n + 1).some((x) => x.type === 'word' && x.i === p.i)))
			out.push({ type: 'swap', i: h.i, n: h.n, alt: swaps[h.swap].alts[h.alt].text }); // not put right since
	}
	// words passed over
	const ends = heard.map((h) => h.i + (h.type === 'swap' ? h.n : 1));
	const reached = new Set(said.map((p) => p.i));
	for (let n = 0; n < heard.length; n++) {
		const to = heard[n].i;
		const at0 = n ? ends[n - 1] : (from ?? to);
		if (to <= at0 || to - at0 > 3) continue;
		for (let i = at0; i < to; i++) {
			if (reached.has(i)) continue; // said another time
			const at = said.findIndex((p) => p.i === to || p.at === to);
			if (at < 0) continue; // nowhere to try it
			// said first of all, the word after it is no longer the one the take opens on
			const after = said[at].i < 0 ? said[at] : { ...said[at], units: words[to].say.mid };
			const text = at
				? [...said.slice(0, at), { units: words[i].say.mid, i }, ...said.slice(at)]
				: [{ units: words[i].say.start, i }, after, ...said.slice(1)];
			if (better(said, text) > margin.skip) out.push({ type: 'skip', i });
			else said = text;
		}
	}
	// a false start is part of what was said: without it, its sounds would be laid to the words beside it
	const tries = heard.flatMap((h, n) => (h.stray ? [n] : []));
	for (const n of stray ? [...tries, heard.length] : tries) {
		const at = n < heard.length ? said.findIndex((p) => p.h === n) : said.length;
		if (at && said[at - 1].h === undefined) continue; // it was the word passed over
		const next = n ? ends[n - 1] : (from ?? heard[0].i);
		const begun = words.slice(next, next + 2).flatMap((w) => w.say.mid);
		let best = said;
		for (let k = 1; k <= begun.length; k++) {
			const text = [...said.slice(0, at), { units: begun.slice(0, k), i: -1 }, ...said.slice(at)];
			if (better(text, best) > 0) best = text;
		}
		said = best;
	}
	// the words that were said
	const units = flat(said);
	const place = said.flatMap((p, n) => p.units.map(() => n));
	const { sites } = check({ heads, calibration, context, units, words: place });
	const last = new Map(said.map((p, n) => [p.i, n])); // said again: only the last time counts
	for (const s of sites) {
		const p = said[s.word];
		if (!s.flag || p.i < 0 || last.get(p.i) !== s.word || !show.includes(s.flag.cls)) continue;
		// the last word of an ayah left unfinished may itself be cut short
		const unfinished = s.word === said.length - 1 && words[p.i + 1] && !words[p.i + 1].a;
		if (unfinished && !paused) continue;
		// an ayah joined to the next: its last word changes, and correctly so
		if (words[p.i + 1]?.a && s.word < said.length - 1) continue;
		const slip: Slip = {
			type: 'sound',
			i: p.i,
			cls: s.flag.cls,
			was: s.window,
			heard: s.flag.alternative,
			units: p.units,
			at: s.i - place.indexOf(s.word),
		};
		// an ending said aloud and then a stop: right if it is the ending the word has when read on, else the wrong vowel
		const full = words[p.i].say.mid.at(-1)!;
		const next = sites[sites.indexOf(s) + 1];
		if (p.stop && s.flag.cls === 'vowel_ins' && next?.word !== s.word && full > 30 && full < 34) {
			if (s.flag.alternative.at(-1) === full) continue;
			slip.cls = 'vowel_sub';
			slip.was = [...s.window, full];
		}
		if (unfinished && slip.cls !== 'vowel_sub') continue; // it lacks sounds, but has no others
		out.push(slip);
	}
	return out;
}
