import { expect, test } from 'vitest';
import { Lifeline } from '../../src/lib/pocket.ts';

/** blocks of a tenth of a second, from a time on in ms: what each of them changed */
const feed = (x: Lifeline, dead: boolean, n: number, from: number) =>
	Array.from({ length: n }, (_, i) => x.hears(dead, 0.1, from + i * 100)).filter(Boolean);

test('nothing but zeros for five seconds: the microphone is gone, and it is said once', () => {
	const x = new Lifeline(0);
	expect(feed(x, false, 50, 0)).toEqual([]);
	expect(feed(x, true, 48, 5000)).toEqual([]);
	expect(feed(x, true, 100, 9800)).toEqual(['gone']);
	expect(feed(x, false, 50, 19_800)).toEqual(['back']);
});
test('a moment of zeros is not the end of it', () => {
	const x = new Lifeline(0);
	for (let i = 0; i < 10; i++) {
		expect(feed(x, true, 20, i * 3000)).toEqual([]);
		expect(feed(x, false, 1, i * 3000 + 2000)).toEqual([]);
	}
});
test('no sound arrives at all: gone too, until it does', () => {
	const x = new Lifeline(0);
	feed(x, false, 10, 0);
	expect(x.still(2000)).toBeNull();
	expect(x.still(6000)).toBe('gone');
	expect(x.still(7000)).toBeNull();
	expect(feed(x, false, 3, 8000)).toEqual(['back']);
});
test('gone, then only zeros arrive: it is not back', () => {
	const x = new Lifeline(0);
	expect(x.still(6000)).toBe('gone');
	expect(feed(x, true, 5, 7000)).toEqual([]);
	expect(feed(x, false, 1, 7500)).toEqual(['back']);
});
