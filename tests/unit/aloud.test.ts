import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { BASMALA_TEXT, passages, readable, toward } from '../../src/lib/aloud.ts';
import type { PageData } from '../../src/lib/types.ts';

const page = (p: number): PageData =>
	JSON.parse(readFileSync(new URL(`../../public/data/p${p}.json`, import.meta.url), 'utf8'));

describe('what is read out of a page', () => {
	test('each ayah once, in order', () => {
		expect(passages(page(9)).map((x) => x.kind === 'ayah' && x.k)).toEqual(['2:58', '2:59', '2:60', '2:61']);
	});
	test('a sura begins with its name and the basmala', () => {
		const all = passages(page(604)).map((x) => (x.kind === 'sura' ? x.sura : x.kind));
		expect(all.slice(0, 3)).toEqual([112, 'basmala', 'ayah']);
		expect(all.filter((x) => x === 'basmala')).toHaveLength(3);
	});
	test('all the ayat of a page, whatever is on it', () => {
		// all 604 take four seconds to read: every ninth, and the last ones, where suras begin in the middle
		for (let p = 1; p <= 604; p += p < 590 ? 9 : 1) {
			const d = page(p);
			const ks = passages(d).flatMap((x) => (x.kind === 'ayah' ? [x.k] : []));
			expect(ks.toSorted(), `page ${p}`).toEqual(Object.keys(d.v).toSorted());
		}
	});
	test('the basmala is as the first page has it', () => {
		expect(
			page(1)
				.v['1:1'].w.map((w) => w.t)
				.join(' '),
		).toBe(BASMALA_TEXT);
	});
});

describe('hidden words', () => {
	const words = ['a', 'b', 'c', 'd'];
	test('are not among what is read, and are one gap however many they are', () => {
		expect(readable(words, () => false)).toEqual(['a b c d']);
		expect(readable(words, () => true)).toEqual([null]);
		expect(readable(words, (i) => i === 1 || i === 2)).toEqual(['a', null, 'd']);
		expect(readable(words, (i) => i % 2 === 0)).toEqual([null, 'b', null, 'd']);
	});
});

describe('the arrows', () => {
	// two lines from right to left, and a short one
	const words = [
		{ line: 0, x: 90 },
		{ line: 0, x: 50 },
		{ line: 0, x: 10 },
		{ line: 1, x: 80 },
		{ line: 1, x: 20 },
		{ line: 2, x: 50 },
	];
	test('left is the next word, also at the end of a line', () => {
		expect(toward('ArrowLeft', words, 0)).toBe(1);
		expect(toward('ArrowLeft', words, 2)).toBe(3);
		expect(toward('ArrowRight', words, 3)).toBe(2);
	});
	test('up and down go to the nearest word', () => {
		expect(toward('ArrowDown', words, 2)).toBe(4);
		expect(toward('ArrowUp', words, 3)).toBe(0);
	});
	test('and off the page at its ends', () => {
		expect(toward('ArrowLeft', words, 5)).toBeNull();
		expect(toward('ArrowDown', words, 5)).toBeNull();
		expect(toward('ArrowRight', words, 0)).toBeNull();
		expect(toward('ArrowUp', words, 1)).toBeNull();
		expect(toward('End', words, 0)).toBe(5);
		expect(toward('Home', words, 4)).toBe(0);
	});
});
