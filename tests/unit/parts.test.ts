// The 240 quarters against the marks of the mushaf, and going from one part to another.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { fraction, neighbour, QUARTERS, standing } from '../../src/lib/parts.ts';
import { quartersOf } from '../../src/lib/range.ts';
import type { MushafIndex } from '../../src/lib/types.ts';

const read = (name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8'));
const index: MushafIndex = read('index');
const text: string[][] = read('text');

test('a quarter begins at every ۞, and otherwise only with a sura', () => {
	const marked = text.flatMap((ayat, s) =>
		ayat.flatMap((x, a) => (x.includes('۞') ? [`${s + 1}:${a + 1}`] : [])),
	);
	expect(QUARTERS).toHaveLength(240);
	expect(QUARTERS.filter((k) => marked.includes(k))).toEqual(marked);
	expect(QUARTERS.filter((k) => !marked.includes(k) && !k.endsWith(':1'))).toEqual([]);
	expect(QUARTERS.filter((_, i) => i % 8 === 0)).toEqual(index.juz.map((k) => k.join(':')));
});

test('where an ayah stands', () => {
	expect(standing('1:1')).toEqual({ juz: 1, hizb: 1, quarters: 0 });
	expect(standing('2:25')).toEqual({ juz: 1, hizb: 1, quarters: 0 });
	expect(standing('2:26')).toEqual({ juz: 1, hizb: 1, quarters: 1 });
	expect(standing('4:24')).toEqual({ juz: 5, hizb: 9, quarters: 0 });
	expect(standing('114:6')).toEqual({ juz: 30, hizb: 60, quarters: 3 });
	expect([0, 1, 2, 3].map(fraction)).toEqual(['', '¼', '½', '¾']);
});

test('the head of every page agrees with its juzʾ', () => {
	for (const { p, juz, s, a } of index.pages) expect(standing(`${s}:${a}`).juz, `page ${p}`).toBe(juz);
});

test('to the part before and after', () => {
	expect(neighbour('quarter', '2:30', 1)).toBe('2:44');
	expect(neighbour('quarter', '2:30', -1), 'first to where this one begins').toBe('2:26');
	expect(neighbour('quarter', '2:26', -1)).toBe('1:1');
	expect(neighbour('hizb', '2:75', 1)).toBe('2:142');
	expect(neighbour('juz', '2:75', 1)).toBe('2:142');
	expect(neighbour('juz', '2:142', -1)).toBe('1:1');
	expect(neighbour('quarter', '1:1', -1)).toBeNull();
	expect(neighbour('hizb', '87:1', 1)).toBeNull();
});

test('stepping by quarter passes through all of them, both ways', () => {
	const walk = (from: string, by: 1 | -1) => {
		const out: string[] = [];
		for (let k: string | null = from; k; k = neighbour('quarter', k, by)) out.push(k);
		return out;
	};
	expect(walk('1:1', 1)).toEqual(QUARTERS);
	expect(walk('100:9', -1)).toEqual(QUARTERS.toReversed());
});

test('the quarters of the aḥzāb hold every ayah once', () => {
	const all = Array.from({ length: 60 }, (_, i) => quartersOf(i + 1, index)).flat(2);
	expect(all).toEqual(text.flatMap((ayat, s) => ayat.map((_, a) => `${s + 1}:${a + 1}`)));
});
