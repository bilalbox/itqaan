// Ranges of the mushaf: juzʾ, ḥizb, page, surah and ayah, or the whole Quran, and drawing Ask me questions from a range.
import { mushafIndex } from './data.ts';
import { pageOf } from './find.ts';
import { PAGES } from './prefs.svelte.ts';
import type { AyahKey, MushafIndex } from './types.ts';

export type Unit = 'page' | 'hizb' | 'juz' | 'sura' | 'all';
export interface Range {
	unit: Unit;
	from: number;
	to: number;
	/** ayah bounds, used when unit is 'sura' */
	a0: number;
	a1: number;
}
export interface QuestionBounds {
	from: number;
	to: number;
}

export const MAX: Record<Unit, number> = { page: PAGES, hizb: 60, juz: 30, sura: 114, all: 1 };

/** The ayah each of the 60 customary aḥzāb begins with (every odd ḥizb begins a juzʾ). */
export const HIZB: readonly AyahKey[] =
	'1:1 2:75 2:142 2:203 2:253 3:15 3:93 3:171 4:24 4:88 4:148 5:27 5:82 6:36 6:111 7:1 7:88 7:171 8:41 9:34 9:93 10:26 11:6 11:84 12:53 13:19 15:1 16:51 17:1 17:99 18:75 20:1 21:1 22:1 23:1 24:21 25:21 26:111 27:56 28:51 29:46 31:22 33:31 34:24 36:28 37:145 39:32 40:41 41:47 43:24 46:1 48:18 51:31 55:1 58:1 62:1 67:1 72:1 78:1 87:1'.split(
		' ',
	);

const rank = (k: AyahKey) => {
	const [s, a] = k.split(':').map(Number);
	return s * 1000 + a;
};

function nextAyah(idx: MushafIndex, k: AyahKey): AyahKey | null {
	const [s, a] = k.split(':').map(Number);
	if (a < idx.surahs[s - 1][2]) return `${s}:${a + 1}`;
	return s < idx.surahs.length ? `${s + 1}:1` : null;
}

function pageFor(idx: MushafIndex, k: AyahKey): number {
	const [s, a] = k.split(':').map(Number);
	return pageOf(idx, s, a);
}

function ayatOnPage(idx: MushafIndex, p: number): AyahKey[] {
	const { pages } = idx;
	const next = pages[p] && `${pages[p].s}:${pages[p].a}`;
	const all: AyahKey[] = [];
	for (let k: AyahKey | null = `${pages[p - 1].s}:${pages[p - 1].a}`; k && k !== next; k = nextAyah(idx, k))
		all.push(k);
	return all;
}

export function ayahCount(s: number, idx: MushafIndex = mushafIndex()): number {
	return idx.surahs[s - 1][2];
}

export function startOf(unit: Unit, n: number, idx: MushafIndex = mushafIndex()): AyahKey | null {
	if (n < 1 || n > MAX[unit]) return null;
	if (unit === 'juz') return idx.juz[n - 1].join(':');
	if (unit === 'hizb') return HIZB[n - 1];
	if (unit === 'page') {
		const { s, a } = idx.pages[n - 1];
		return `${s}:${a}`;
	}
	if (unit === 'sura') return `${n}:1`;
	return '1:1';
}

/** The last ayah of this unit, or of the whole Quran when nothing follows. */
export function endOf(unit: Unit, n: number, idx: MushafIndex = mushafIndex()): AyahKey {
	const next = startOf(unit, n + 1, idx);
	if (!next) return '114:6';
	let k = startOf(unit, n, idx)!;
	let last = k;
	while (k && k !== next) {
		last = k;
		k = nextAyah(idx, k)!;
	}
	return last;
}

export function juzOf(k: AyahKey, idx: MushafIndex = mushafIndex()): number {
	return idx.pages[pageFor(idx, k) - 1].juz;
}

export function hizbOf(k: AyahKey): number {
	const at = rank(k);
	let n = 1;
	for (let i = 0; i < HIZB.length; i++) if (rank(HIZB[i]) <= at) n = i + 1;
	return n;
}

/** Which page, ḥizb, juzʾ or surah this ayah sits in. */
export function indexOf(unit: Unit, k: AyahKey, idx: MushafIndex = mushafIndex()): number {
	if (unit === 'page') return pageFor(idx, k);
	if (unit === 'juz') return juzOf(k, idx);
	if (unit === 'hizb') return hizbOf(k);
	if (unit === 'sura') return Number(k.split(':')[0]);
	return 1;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.trunc(n)));

export function normalizeRange(r: Range, idx: MushafIndex = mushafIndex()): Range {
	const max = MAX[r.unit];
	if (r.unit === 'all') return { unit: 'all', from: 1, to: 1, a0: 1, a1: 1 };
	let from = clamp(r.from, 1, max);
	let to = clamp(r.to, 1, max);
	if (r.unit === 'sura') {
		let a0 = clamp(r.a0, 1, ayahCount(from, idx));
		let a1 = clamp(r.a1, 1, ayahCount(to, idx));
		if (from > to || (from === to && a0 > a1)) [from, to, a0, a1] = [to, from, a1, a0];
		return { unit: 'sura', from, to, a0, a1 };
	}
	if (from > to) [from, to] = [to, from];
	return { unit: r.unit, from, to, a0: 1, a1: 1 };
}

/** Every ayah from the first of `from` to the last of `to`. A surah range can start and stop mid-surah. */
export function ayatIn(r: Range, idx: MushafIndex = mushafIndex()): AyahKey[] {
	const norm = normalizeRange(r, idx);
	if (norm.unit === 'sura') {
		const first = `${norm.from}:${norm.a0}`;
		const last = `${norm.to}:${norm.a1}`;
		const out: AyahKey[] = [];
		for (let k: AyahKey | null = first; k; k = nextAyah(idx, k)) {
			out.push(k);
			if (k === last) break;
		}
		return out;
	}
	const end = startOf(norm.unit, norm.to + 1, idx);
	const out: AyahKey[] = [];
	for (let k = startOf(norm.unit, norm.from, idx); k && k !== end; k = nextAyah(idx, k)) out.push(k);
	return out;
}

/** Keep the same stretch, named in another unit. */
export function switchUnit(r: Range, unit: Unit, idx: MushafIndex = mushafIndex()): Range {
	if (unit === 'all') return { unit: 'all', from: 1, to: 1, a0: 1, a1: 1 };
	const keys = ayatIn(r, idx);
	const first = keys[0];
	const last = keys[keys.length - 1];
	if (unit === 'sura')
		return normalizeRange(
			{
				unit: 'sura',
				from: indexOf('sura', first, idx),
				to: indexOf('sura', last, idx),
				a0: Number(first.split(':')[1]),
				a1: Number(last.split(':')[1]),
			},
			idx,
		);
	return normalizeRange(
		{ unit, from: indexOf(unit, first, idx), to: indexOf(unit, last, idx), a0: 1, a1: 1 },
		idx,
	);
}

/** Unique pages in reading order covering these ayat. */
export function pagesIn(ayat: readonly AyahKey[], idx: MushafIndex = mushafIndex()): number[] {
	const out: number[] = [];
	for (const k of ayat) {
		const p = pageFor(idx, k);
		if (out.at(-1) !== p) out.push(p);
	}
	return out;
}

/** Folds text for range-picker search: Arabic/Latin diacritics, punctuation, and Arabic-Indic digits. */
export const foldSearch = (s: string) =>
	s
		.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
		.toLowerCase()
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Draws `count` random questions inside `ayat`. Avoids overlapping stretches whenever the range allows it.
 * A page-length question runs through the ayah at the same place on the page `len` pages later, capped at the range end.
 */
export function drawQuestions(
	ayat: readonly AyahKey[],
	count: number,
	len: number,
	lenUnit: 'ayah' | 'page',
	idx: MushafIndex = mushafIndex(),
	rng: () => number = Math.random,
): QuestionBounds[] {
	const n = ayat.length;
	if (!n || count <= 0) return [];
	const posByKey = new Map<AyahKey, number>();
	for (let i = 0; i < n; i++) posByKey.set(ayat[i], i);

	const rawEnd = (from: number): number => {
		if (lenUnit === 'ayah') return from + len - 1;
		const p = pageFor(idx, ayat[from]);
		const laterPage = p + len;
		if (laterPage > PAGES) return n;
		const page = ayatOnPage(idx, p);
		const later = ayatOnPage(idx, laterPage);
		const at = page.indexOf(ayat[from]) / Math.max(1, page.length);
		const upTo = later[Math.min(later.length - 1, Math.floor(at * later.length))];
		const i = upTo ? posByKey.get(upTo) : undefined;
		return i === undefined ? n : Math.max(from, i);
	};

	const ends = Array.from({ length: n }, (_, i) => rawEnd(i));
	const overlaps = (a: number, b: number, chosen: QuestionBounds[]) =>
		chosen.some((x) => a <= x.to && b >= x.from);
	const pick = <T>(xs: T[]): T => xs[Math.min(xs.length - 1, Math.floor(rng() * xs.length))];
	const all = Array.from({ length: n }, (_, i) => i);

	// Try a few times to pack non-overlapping full-length questions if the range is tight
	let best: QuestionBounds[] = [];
	for (let attempt = 0; attempt < 8; attempt++) {
		const chosen: QuestionBounds[] = [];
		while (chosen.length < count) {
			const full = all.filter((f) => ends[f] < n && !overlaps(f, ends[f], chosen));
			if (!full.length) break;
			const f = pick(full);
			chosen.push({ from: f, to: ends[f] });
		}
		if (chosen.length === count) return chosen;
		if (chosen.length > best.length) best = chosen;
	}

	const out = [...best];
	while (out.length < count) {
		const clipped = all.filter((f) => !overlaps(f, Math.min(ends[f], n - 1), out));
		if (clipped.length) {
			const f = pick(clipped);
			out.push({ from: f, to: Math.min(ends[f], n - 1) });
			continue;
		}
		const distinct = all.filter((f) => !out.some((x) => x.from === f));
		const f = pick(distinct.length ? distinct : all);
		out.push({ from: f, to: Math.min(ends[f], n - 1) });
	}
	return out;
}
