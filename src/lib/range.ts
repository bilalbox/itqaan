// Ranges of the mushaf: juzʾ, ḥizb, page, surah and ayah, or the whole Quran, and drawing Ask me questions from a range.
import { ayatOf, following, mushafIndex, pageOfAyah } from './data.ts';
import { MAX, PAGES } from './prefs.svelte.ts';
import { before } from './recitation.ts';
import type { AyahKey, LenUnit, MushafIndex, Range, Unit } from './types.ts';

export interface QuestionBounds {
	from: number;
	to: number;
}

/** The ayah each of the 60 customary aḥzāb begins with (every odd ḥizb begins a juzʾ). */
export const HIZB: readonly AyahKey[] =
	'1:1 2:75 2:142 2:203 2:253 3:15 3:93 3:171 4:24 4:88 4:148 5:27 5:82 6:36 6:111 7:1 7:88 7:171 8:41 9:34 9:93 10:26 11:6 11:84 12:53 13:19 15:1 16:51 17:1 17:99 18:75 20:1 21:1 22:1 23:1 24:21 25:21 26:111 27:56 28:51 29:46 31:22 33:31 34:24 36:28 37:145 39:32 40:41 41:47 43:24 46:1 48:18 51:31 55:1 58:1 62:1 67:1 72:1 78:1 87:1'.split(
		' ',
	);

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
		k = following(k, idx)!;
	}
	return last;
}

/** Which of these, in order, an ayah falls in: the last that begins at it or before. */
const lastBegun = (starts: readonly AyahKey[], k: AyahKey) =>
	starts.findLastIndex((x) => before(x, k) <= 0) + 1;
/** The juzʾ of the ayah itself: four of them begin in the middle of a page. */
export const juzOf = (k: AyahKey, idx: MushafIndex = mushafIndex()) =>
	lastBegun(
		idx.juz.map((x) => x.join(':')),
		k,
	);
export const hizbOf = (k: AyahKey) => lastBegun(HIZB, k);

/** Which page, ḥizb, juzʾ or surah this ayah sits in. */
export function indexOf(unit: Unit, k: AyahKey, idx: MushafIndex = mushafIndex()): number {
	if (unit === 'page') return pageOfAyah(k, idx);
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
		for (let k: AyahKey | null = first; k; k = following(k, idx)) {
			out.push(k);
			if (k === last) break;
		}
		return out;
	}
	const end = startOf(norm.unit, norm.to + 1, idx);
	const out: AyahKey[] = [];
	for (let k = startOf(norm.unit, norm.from, idx); k && k !== end; k = following(k, idx)) out.push(k);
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
		const p = pageOfAyah(k, idx);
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
 * Places `count` questions that do not overlap, any such choice as likely as another, or null when they do not fit. ends: where a
 * question from each ayah would end; one that ends past the last ayah is not to be used.
 */
function pack(ends: readonly number[], count: number, rng: () => number): QuestionBounds[] | null {
	const n = ends.length;
	// ways[c][i]: in how many ways c questions fit from ayah i on
	const ways = [new Float64Array(n + 1).fill(1)];
	for (let c = 1; c <= count; c++) {
		const w = new Float64Array(n + 1);
		for (let i = n - 1; i >= 0; i--) w[i] = w[i + 1] + (ends[i] < n ? ways[c - 1][ends[i] + 1] : 0);
		ways.push(w);
	}
	if (!ways[count][0]) return null;
	const out: QuestionBounds[] = [];
	for (let i = 0, c = count; c > 0; ) {
		const here = ends[i] < n ? ways[c - 1][ends[i] + 1] : 0;
		if (here && (!ways[c][i + 1] || rng() * ways[c][i] < here)) {
			out.push({ from: i, to: ends[i] });
			i = ends[i] + 1;
			c--;
		} else i++;
	}
	return out;
}

/**
 * Draws `count` random questions inside `ayat`, in random order. They overlap only when the range is too short for so many.
 * A page-length question runs through the ayah at the same place on the page `len` pages later, capped at the range end.
 */
export function drawQuestions(
	ayat: readonly AyahKey[],
	count: number,
	len: number,
	lenUnit: LenUnit,
	idx: MushafIndex = mushafIndex(),
	rng: () => number = Math.random,
): QuestionBounds[] {
	const n = ayat.length;
	if (!n || count <= 0) return [];
	const at = new Map(ayat.map((k, i) => [k, i]));

	/** where a question from here ends; n or more: past the range */
	const end = (from: number): number => {
		if (lenUnit === 'ayah') return from + len - 1;
		const p = pageOfAyah(ayat[from], idx);
		if (p + len > PAGES) return n;
		const page = ayatOf(p, idx);
		const later = ayatOf(p + len, idx);
		return at.get(later[Math.floor((page.indexOf(ayat[from]) / page.length) * later.length)]) ?? n;
	};
	const ends = ayat.map((_, i) => end(i));
	const cut = ends.map((x) => Math.min(x, n - 1)); // the last one may have to do with what remains
	let out = pack(ends, count, rng);
	for (let c = count; !out; c--) out = pack(cut, c, rng);
	while (out.length < count) {
		const fresh = ayat.flatMap((_, i) => (out.some((x) => x.from === i) ? [] : [i]));
		const from = fresh.length ? fresh[Math.floor(rng() * fresh.length)] : Math.floor(rng() * n);
		out.push({ from, to: cut[from] });
	}
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}
