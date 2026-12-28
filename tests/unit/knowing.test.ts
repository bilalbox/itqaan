// Saying what is memorised: by juzʾ, by surah, and pages that surahs share.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { everything, extentOf, type Known, type KnownBy, knownFrom, tapped } from '../../src/lib/knowing.ts';
import type { Firmness } from '../../src/lib/passes.ts';
import type { MushafIndex } from '../../src/lib/types.ts';

const idx: MushafIndex = JSON.parse(readFileSync('public/data/index.json', 'utf8'));
const none = knownFrom(new Map());
const tap = (x: Known, by: KnownBy, ...ns: number[]) => ns.reduce((y, n) => tapped(y, by, n, idx), x);
const pages = (x: Known) => [...x.pages.keys()].sort((a, b) => a - b);
const extent = (x: Known, by: KnownBy, n: number) => extentOf(x, by, n, idx);

test('a juzʾ goes from known to shaky to weak to not known', () => {
	let x = none;
	const seen = [];
	for (let i = 0; i < 5; i++) {
		seen.push(extent(x, 'juz', 1));
		x = tap(x, 'juz', 1);
	}
	expect(seen).toEqual(['none', 'firm', 'shaky', 'weak', 'none']);
	expect(pages(x)).toHaveLength(21);
	expect(extent(x, 'juz', 2)).toBe('none');
	expect(extent(x, 'sura', 2)).toBe('some');
});

test('a page shared with a surah that is not chosen is left out until it is', () => {
	const naba = tap(none, 'sura', 78);
	expect(pages(naba)).toEqual([582]);
	expect(extent(naba, 'sura', 78), 'all of it that can be').toBe('firm');
	expect(extent(naba, 'sura', 79)).toBe('none');
	const both = tap(naba, 'sura', 79);
	expect(pages(both)).toEqual([582, 583, 584]);
	expect(pages(tap(both, 'sura', 79, 79, 79)), 'and goes with it').toEqual([582]);
});

test('three surahs of one page fill it together, in any order', () => {
	const two = tap(none, 'sura', 114, 112);
	expect(pages(two)).toEqual([]);
	expect(extent(two, 'sura', 112)).toBe('some');
	expect(extent(tap(two, 'sura', 112), 'sura', 112), 'a tap takes it back').toBe('none');
	expect(pages(tap(two, 'sura', 113))).toEqual([604]);
	expect(extent(tap(two, 'sura', 113), 'sura', 112)).toBe('firm');
});

test('what was marked comes back when a tap goes round', () => {
	const was = new Map<number, Firmness>([
		[1, 'firm'],
		[2, 'weak'],
	]);
	const x = tap(knownFrom(was), 'juz', 1);
	expect(x.pages.get(2)).toBe('weak');
	expect(extent(x, 'juz', 1)).toBe('mixed');
	const round = tap(x, 'juz', 1, 1, 1, 1);
	expect(round.pages.get(2)).toBe('weak');
	expect(round.pages.get(3)).toBe('firm');
	expect(everything(none).pages.size).toBe(604);
	expect(everything(knownFrom(was)).pages.get(2)).toBe('weak');
});
