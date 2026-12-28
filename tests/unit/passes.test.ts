// The record of passes: which pages of a recitation count, what is missed on them, and a weak page's early returns.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ayatOf } from '../../src/lib/data.ts';
import {
	dayOf,
	KEPT,
	markOf,
	type PageRecord,
	packPages,
	passesIn,
	readPages,
	readWaiting,
	suggest,
	type Waiting,
	waitingWith,
	withPass,
} from '../../src/lib/passes.ts';
import { Recitation, type Report } from '../../src/lib/recitation.ts';
import type { MushafIndex } from '../../src/lib/types.ts';
import { Weak } from '../../src/lib/weak.svelte.ts';

const idx: MushafIndex = JSON.parse(readFileSync('public/data/index.json', 'utf8'));
const [P, NEXT] = [604, 603];
const ks = ayatOf(P, idx);

/** ayat of three words, and a clock that moves when told */
function begin() {
	const weak = new Weak();
	weak.clear();
	let time = 0;
	const r = new Recitation(
		weak,
		() => 3,
		() => time,
	);
	r.begin();
	const wait = () => {
		time += 5000;
	};
	const say = (k: string) => r.heard([0, 1, 2].map((w): Report => ({ type: 'word', k, w })));
	const byHand = (k: string) => {
		wait();
		r.recited(k);
	};
	return { r, say, byHand, passes: () => passesIn(r, idx) };
}
const slip = (k: string, ...ws: number[]): Report => ({ type: 'slip', words: ws.map((w) => ({ k, w })) });
const word = (k: string, w: number): Report => ({ type: 'word', k, w });

test('a page counts once every ayah of it was recited, heard or by hand', () => {
	const x = begin();
	for (const k of ks.slice(1)) x.say(k);
	expect(x.passes()).toEqual([]);
	x.byHand(ks[0]);
	expect(x.passes()).toEqual([{ p: P, how: 'heard', misses: { peeks: 0, words: 0, sounds: 0 } }]);
	for (const k of ayatOf(NEXT, idx)) x.byHand(k);
	expect(x.passes().map((o) => [o.p, o.how])).toEqual([
		[NEXT, 'hand'],
		[P, 'heard'],
	]);
	x.r.begin();
	expect(x.passes()).toEqual([]);
});

test('what was only revealed, tapped straight through, or said over a revealed page does not', () => {
	const x = begin();
	x.r.reveal(ks);
	for (const k of ks) x.say(k);
	expect(x.passes()).toEqual([]);
	x.r.hide(ks);
	for (const k of ks) x.r.recited(k);
	expect(x.passes()).toEqual([]);
	x.r.hide(ks);
	for (const k of ks) x.byHand(k);
	expect(x.passes()).toHaveLength(1);
});

test('misses stay when an ayah is hidden and tried again, and a page keeps to its own', () => {
	const x = begin();
	x.r.peek(ks[0], 1);
	x.r.peek(ks[0], 1);
	x.r.peek(ks[0], 2);
	x.r.peek(ayatOf(NEXT, idx)[0], 0);
	x.r.hide([ks[0]]);
	for (const k of ks) x.say(k);
	expect(x.passes()[0].misses.peeks).toBe(2);
});

test('a slip over several words is one, and none once it is put right or taken back', () => {
	const x = begin();
	x.r.heard([word(ks[0], 0), slip(ks[0], 1, 2)]);
	expect(x.r.misses(ks).words).toBe(1);
	x.r.heard([word(ks[0], 1)]);
	expect(x.r.misses(ks).words).toBe(1);
	x.r.heard([word(ks[0], 2)]);
	expect(x.r.misses(ks).words).toBe(0);
	x.r.heard([word(ks[1], 0), slip(ks[1], 1), word(ks[1], 2)]);
	x.r.doubted(ks[1], [{ word: 0, heard: null, was: { word: 'x', from: 0, to: 1 } as never }]);
	expect(x.r.misses(ks)).toEqual({ peeks: 0, words: 1, sounds: 1 });
	x.r.takeBack(x.r.slipAt(ks[1], 1)!);
	expect(x.r.misses(ks)).toEqual({ peeks: 0, words: 0, sounds: 1 });
});

test('only what the reader asked for is suggested from: possible slips are not measured for it yet', () => {
	const of = (peeks: number, words = 0, sounds = 0) => suggest({ peeks, words, sounds });
	expect([of(0), of(1), of(2), of(4), of(5)]).toEqual(['firm', 'firm', 'shaky', 'shaky', 'weak']);
	expect(of(0, 9, 9)).toBe('firm');
});

const fresh: PageRecord = { firmness: 'firm', passes: [] };
const pass = (day: number, firmness: PageRecord['firmness']) => ({ day, how: 'hand' as const, firmness });

test('a weak page returns after 1, 3 and 7 days, and is marked until it is back in the rotation', () => {
	let x = withPass(fresh, pass(100, 'weak'));
	const dues = [];
	while (x.back) {
		expect(markOf(x)).toBe('weak');
		dues.push(x.back.due);
		x = withPass(x, pass(x.back.due, 'firm'));
	}
	expect(dues).toEqual([101, 104, 111]);
	expect(markOf(x)).toBe('firm');
});

test('before its day a weak page does not move on; shaky repeats the wait and weak begins again', () => {
	const x = withPass(withPass(fresh, pass(100, 'weak')), pass(101, 'firm'));
	expect(x.back).toEqual({ step: 1, due: 104 });
	expect(withPass(x, pass(102, 'firm')).back).toEqual({ step: 1, due: 104 });
	expect(withPass(x, pass(104, 'shaky')).back).toEqual({ step: 1, due: 107 });
	expect(withPass(x, pass(104, 'weak')).back).toEqual({ step: 0, due: 105 });
});

test('a shaky page is marked, and waits for the rotation', () => {
	const x = withPass(fresh, pass(100, 'shaky'));
	expect(x.back).toBeUndefined();
	expect(markOf(x)).toBe('shaky');
});

test('the latest passes are kept, and read back as they were', () => {
	let x = withPass(fresh, pass(1, 'weak'));
	for (let d = 2; d < 30; d++) x = withPass(x, pass(d, d % 2 ? 'firm' : 'weak'));
	expect(x.passes).toHaveLength(KEPT);
	expect(x.passes.at(-1)!.day).toBe(29);
	const pages = { 3: x, 604: fresh };
	expect(readPages(JSON.parse(JSON.stringify(packPages(pages))), 604)).toEqual(pages);
});

test('what makes no sense in what was kept is left out', () => {
	expect(readPages(null, 604)).toEqual({});
	expect(readPages({ 0: [0, 0, []], 605: [0, 0, []], x: [0, 0, []], 5: 'no', 6: [9, 0, []] }, 604)).toEqual(
		{},
	);
	expect(readPages({ 7: [1, [9, 5], [[5, 0, 0], [-1, 0, 0], [6, 8, 0], 'no']] }, 604)).toEqual({
		7: { firmness: 'shaky', passes: [{ day: 5, how: 'heard', firmness: 'firm' }] },
	});
});

test("a day is the reader's own, from midnight to midnight", () => {
	expect(dayOf(new Date(2026, 11, 28, 0, 1))).toBe(dayOf(new Date(2026, 11, 28, 23, 59)));
	expect(dayOf(new Date(2026, 11, 29, 0, 1)) - dayOf(new Date(2026, 11, 28, 23, 59))).toBe(1);
});

test('a page that waits is asked about once, with all that was missed on it', () => {
	const x = (p: number, peeks: number, day = 5): Waiting => ({
		p,
		day,
		how: 'heard',
		misses: { peeks, words: 1, sounds: 0 },
	});
	const all = waitingWith([x(3, 1), x(4, 0)], [x(3, 2, 6)]);
	expect(all).toEqual([{ ...x(3, 3, 6), misses: { peeks: 3, words: 2, sounds: 0 } }, x(4, 0)]);
	expect(readWaiting(JSON.stringify(all), 604)).toEqual(all);
	for (const bad of [null, '{', '{}', 'null', '[1,null,{"p":0},{"p":3,"day":4,"how":"told"}]'])
		expect(readWaiting(bad, 604)).toEqual([]);
});

test('a recitation that is over is told of before it is forgotten', () => {
	const x = begin();
	let seen = 0;
	x.r.onOver(() => {
		seen = x.passes().length;
	});
	for (const k of ks) x.say(k);
	x.r.begin();
	expect(seen).toBe(1);
	expect(x.passes()).toEqual([]);
});
