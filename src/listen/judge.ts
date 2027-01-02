// SPDX-License-Identifier: LicenseRef-NPL-1.3 (LICENSES/NPL-1.3.txt): it builds on feedback.ts, which follows Quran Lab's documentation.
// What to look at in a take, once it has ended: words that may have been left out or said as in a look-alike ayah, then vowels
// and letters inside the words that were said. It first settles what was recited (the reading closest to what was heard, with
// stops, repeats and gaps), then runs the documented engine on that reading.
// Left-out words, look-alikes and words that were another altogether are this app's own additions to that engine. How often they are
// wrong: research/recitation.
import { type Calibration, check, type Heads, likelihood } from './feedback.ts';
import type { Heard, Swap, Word } from './follower.ts';

/**
 * How much likelier, in nats, the take has to be with a word left out, or another wording said, than with the text as it is. other: with
 * a word that was followed as this one, but sounded otherwise in most places. An accent does that too, by less.
 */
export const MARGIN = { skip: 6, swap: 3, other: 10 };
/** The shortest silence, in frames, that is a stop. */
const PAUSE = 5;
/** The checks of the engine that are shown: a vowel said as another, and a letter left out. */
export const SHOW = ['vowel_sub', 'cons_del'];

/** Words count from the start of the text the follower was given. */
export type Slip =
	/** n: so many words in a row that the reader has passed over a part of the text, not only missed a word */
	| { type: 'skip'; i: number; n?: number }
	/** alt: the wording of another ayah that was heard; without one, what was heard is only known not to be this word */
	| { type: 'swap'; i: number; n: number; alt?: string }
	/** units: how the whole word should have sounded; at: where in them the place is */
	| { type: 'sound'; i: number; cls: string; was: number[]; heard: number[]; units: number[]; at: number };

/** The most words in a row that are looked at one by one when they were not heard. */
const FEW = 3;
/** Is what lies between these words, the last not counted, a part of the text: many words, or a whole ayah? */
export const isPart = (words: Pick<Word, 'a'>[], from: number, to: number): boolean =>
	to - from > FEW || hasAyah(words, from, to);
const hasAyah = (words: Pick<Word, 'a'>[], from: number, to: number): boolean => {
	const opens = words.findIndex((w, i) => i >= from && w.a);
	return opens >= 0 && opens < to && words.slice(opens + 1, to + 1).some((w) => w.a);
};

/**
 * What has to be missing before the first word of a take to be told of, where it may well begin later than expected: a part of the
 * text, or a whole ayah of more than a few words.
 */
export type Least = 'part' | 'ayah';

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
	least,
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
	/** see Take */
	least?: Least;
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
		if (to <= at0) continue;
		if (!n && least && !isPart(words, at0, to)) continue;
		if (!n && least === 'ayah' && !(to - at0 > FEW && hasAyah(words, at0, to))) continue;
		if (isPart(words, at0, to)) {
			// said another time in this take, if only in part: they went back for it
			if (words.slice(at0, to).some((_, d) => reached.has(at0 + d))) continue;
			const at = said.findIndex((p) => p.h === n || (p.h === undefined && p.i === to));
			if (at < 0) continue;
			const part = words.slice(at0, to).map((w, d) => ({ units: w.say.mid, i: at0 + d }));
			const text = [...said.slice(0, at), ...part, ...said.slice(at)];
			if (better(said, text) > margin.skip) out.push({ type: 'skip', i: at0, n: to - at0 });
			else said = text;
			continue;
		}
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
	// the last word of an ayah left unfinished may itself be cut short
	const cut = (n: number) => n === said.length - 1 && !!words[said[n].i + 1] && !words[said[n].i + 1].a;
	// a word of which the engine hears most places otherwise was another word; surely so if the follower did not hear it either
	const other = new Set<number>();
	said.forEach((p, n) => {
		if (p.i < 0 || last.get(p.i) !== n || cut(n)) return;
		const of = sites.filter((s) => s.word === n);
		const off = of.filter((s) => s.flag);
		if (!off.length || off.length < of.length / 2) return;
		if (p.h !== undefined) {
			if (off.length < 2) return;
			const as = [...units];
			for (const { i, window, flag } of off.reverse()) as.splice(i, window.length, ...flag!.alternative);
			const more = likelihood(heads.log_probs, as) - likelihood(heads.log_probs, units);
			if (more <= margin.other) return;
		}
		other.add(n);
		out.push({ type: 'swap', i: p.i, n: 1 });
	});
	for (const s of sites) {
		const p = said[s.word];
		if (!s.flag || p.i < 0 || last.get(p.i) !== s.word || other.has(s.word)) continue;
		const unfinished = cut(s.word);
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
		if (!show.includes(slip.cls)) continue;
		if (unfinished && slip.cls !== 'vowel_sub') continue; // it lacks sounds, but has no others
		out.push(slip);
	}
	return out;
}
