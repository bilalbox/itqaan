// Ranges of the mushaf (juzʾ, ḥizb, page, surah and ayah, or the whole Quran), unit switching, search folding, and drawing
// non-overlapping Ask me questions.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { HIZB } from '../../src/lib/parts.ts';
import {
	ayatIn,
	drawQuestions,
	endOf,
	foldSearch,
	hizbOf,
	indexOf,
	juzOf,
	normalizeRange,
	pagesIn,
	startOf,
	switchUnit,
} from '../../src/lib/range.ts';
import type { MushafIndex } from '../../src/lib/types.ts';

const idx: MushafIndex = JSON.parse(readFileSync('public/data/index.json', 'utf8'));

test('the sixty customary hizb starts are strictly ordered and every odd hizb starts a juz', () => {
	expect(HIZB).toHaveLength(60);
	for (let j = 0; j < 30; j++) {
		expect(HIZB[j * 2]).toBe(idx.juz[j].join(':'));
	}
	for (let i = 1; i < HIZB.length; i++) {
		const [s0, a0] = HIZB[i - 1].split(':').map(Number);
		const [s1, a1] = HIZB[i].split(':').map(Number);
		expect(s1 * 1000 + a1).toBeGreaterThan(s0 * 1000 + a0);
	}
});

test('startOf, endOf, and ayatIn cover juz, hizb, page, mid-surah, and the whole Quran', () => {
	expect(startOf('juz', 30, idx)).toBe('78:1');
	expect(endOf('juz', 30, idx)).toBe('114:6');
	expect(startOf('hizb', 60, idx)).toBe('87:1');
	expect(endOf('hizb', 59, idx)).toBe('86:17');
	expect(startOf('page', 9, idx)).toBe('2:58');
	expect(endOf('page', 9, idx)).toBe('2:61');
	expect(ayatIn({ unit: 'page', from: 9, to: 9, a0: 1, a1: 1 }, idx)).toEqual([
		'2:58',
		'2:59',
		'2:60',
		'2:61',
	]);
	expect(ayatIn({ unit: 'sura', from: 2, to: 2, a0: 59, a1: 60 }, idx)).toEqual(['2:59', '2:60']);
	const all = ayatIn({ unit: 'all', from: 1, to: 1, a0: 1, a1: 1 }, idx);
	expect(all[0]).toBe('1:1');
	expect(all.at(-1)).toBe('114:6');
	expect(all).toHaveLength(6236);
});

test('switching units preserves the stretch', () => {
	const juz30 = { unit: 'juz' as const, from: 30, to: 30, a0: 1, a1: 1 };
	const asPages = switchUnit(juz30, 'page', idx);
	expect(asPages).toMatchObject({ unit: 'page', from: 582, to: 604 });
	const asSura = switchUnit(asPages, 'sura', idx);
	expect(asSura).toMatchObject({ unit: 'sura', from: 78, to: 114, a0: 1, a1: 6 });
	const asHizb = switchUnit(asSura, 'hizb', idx);
	expect(asHizb).toMatchObject({ unit: 'hizb', from: 59, to: 60 });
	const backToJuz = switchUnit(asHizb, 'juz', idx);
	expect(backToJuz).toMatchObject({ unit: 'juz', from: 30, to: 30 });

	// mid-surah to page and back
	const mid = { unit: 'sura' as const, from: 2, to: 2, a0: 59, a1: 60 };
	expect(switchUnit(mid, 'page', idx)).toMatchObject({ unit: 'page', from: 9, to: 9 });
	expect(indexOf('hizb', '2:75', idx)).toBe(2);
	expect(juzOf('2:142', idx)).toBe(2);
	expect(hizbOf('2:74')).toBe(1);
});

test('a juz that begins mid-page is the juz of its own ayat, not of the page', () => {
	expect([juzOf('3:92', idx), juzOf('3:93', idx)]).toEqual([3, 4]);
	expect([juzOf('45:37', idx), juzOf('46:1', idx)]).toEqual([25, 26]);
	const juz26 = { unit: 'juz' as const, from: 26, to: 26, a0: 1, a1: 1 };
	expect(switchUnit(switchUnit(juz26, 'sura', idx), 'juz', idx)).toMatchObject({ from: 26, to: 26 });
});

test('normalizeRange swaps inverted bounds and clamps ayah counts', () => {
	expect(normalizeRange({ unit: 'page', from: 15, to: 9, a0: 1, a1: 1 }, idx)).toMatchObject({
		from: 9,
		to: 15,
	});
	expect(normalizeRange({ unit: 'sura', from: 2, to: 2, a0: 61, a1: 58 }, idx)).toMatchObject({
		from: 2,
		to: 2,
		a0: 58,
		a1: 61,
	});
	expect(normalizeRange({ unit: 'sura', from: 114, to: 114, a0: 1, a1: 99 }, idx)).toMatchObject({
		a0: 1,
		a1: 6,
	});
});

test('pagesIn returns the ordered unique pages covering a stretch', () => {
	expect(pagesIn(ayatIn({ unit: 'sura', from: 2, to: 2, a0: 60, a1: 63 }, idx), idx)).toEqual([9, 10]);
});

test('foldSearch matches Arabic, transliterated Latin, and Western or Arabic-Indic numbers', () => {
	expect(foldSearch('البقرة')).toBe(foldSearch('الْبَقَرَةِ'));
	expect(foldSearch('Al-Baqarah')).toBe('albaqarah');
	expect(foldSearch('٣٠')).toBe('30');
	expect(foldSearch('٠٩')).toBe('09');
});

test('drawQuestions picks non-overlapping starts when the range is long enough', () => {
	const ayat = ayatIn({ unit: 'juz', from: 30, to: 30, a0: 1, a1: 1 }, idx);
	let seed = 42;
	const rng = () => {
		seed = (seed * 1664525 + 1013904223) >>> 0;
		return seed / 2 ** 32;
	};
	const qs = drawQuestions(ayat, 10, 5, 'ayah', idx, rng);
	expect(qs).toHaveLength(10);
	for (const q of qs) {
		expect(q.to - q.from + 1).toBe(5);
		expect(q.from).toBeGreaterThanOrEqual(0);
		expect(q.to).toBeLessThan(ayat.length);
	}
	for (let i = 0; i < qs.length; i++) {
		for (let j = i + 1; j < qs.length; j++) {
			expect(qs[i].from > qs[j].to || qs[j].from > qs[i].to).toBe(true);
		}
	}
});

test('drawQuestions uses whatever remains when the range is shorter than one question', () => {
	const ayat = ayatIn({ unit: 'sura', from: 2, to: 2, a0: 58, a1: 60 }, idx); // 3 ayat
	const qs = drawQuestions(ayat, 1, 5, 'ayah', idx, () => 0);
	expect(qs).toEqual([{ from: 0, to: 2 }]);
});

test('drawQuestions in page units runs through the same position on the page N pages later, capped at range end', () => {
	const ayat = ayatIn({ unit: 'page', from: 9, to: 11, a0: 1, a1: 1 }, idx);
	// Page 9 has 4 ayat (2:58..2:61). Starting at index 0 (2:58, top of page 9), 1 page later is page 10 top (2:62).
	const qs = drawQuestions(ayat, 1, 1, 'page', idx, () => 0);
	expect(ayat[qs[0].from]).toBe('2:58');
	expect(ayat[qs[0].to]).toBe('2:62');

	// Capped at range end when N pages later is past the range
	const short = ayatIn({ unit: 'page', from: 9, to: 9, a0: 1, a1: 1 }, idx);
	const capped = drawQuestions(short, 1, 2, 'page', idx, () => 0);
	expect(capped).toEqual([{ from: 0, to: short.length - 1 }]);
});

test('drawQuestions never overlaps when the questions fit, however tightly', () => {
	const from = (n: number) => ayatIn({ unit: 'sura', from: 2, to: 2, a0: 1, a1: n }, idx);
	for (const [n, count, len] of [
		[25, 5, 5],
		[83, 10, 7],
		[12, 4, 3],
		[23, 5, 5], // four whole ones, and what remains
	])
		for (let i = 0; i < 200; i++) {
			const qs = drawQuestions(from(n), count, len, 'ayah', idx).sort((a, b) => a.from - b.from);
			expect(qs).toHaveLength(count);
			for (const [j, q] of qs.entries()) if (j) expect(q.from).toBeGreaterThan(qs[j - 1].to);
		}
	expect(drawQuestions(from(6), 3, 5, 'ayah', idx), 'too short for three').toHaveLength(3);
});

test('drawQuestions can begin anywhere, and does not always ask in the order of the mushaf', () => {
	const ayat = ayatIn({ unit: 'sura', from: 2, to: 2, a0: 1, a1: 20 }, idx);
	const draws = Array.from({ length: 2000 }, () => drawQuestions(ayat, 2, 5, 'ayah', idx));
	expect(new Set(draws.flat().map((q) => q.from)).size).toBe(16);
	const forwards = draws.filter(([a, b]) => a.from < b.from).length;
	expect(forwards).toBeGreaterThan(800);
	expect(forwards).toBeLessThan(1200);
});
