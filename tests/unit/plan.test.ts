// What is due: the rotation and its portions, weak pages returning, days that are missed, and changing the plan.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Firmness } from '../../src/lib/passes.ts';
import {
	dueOn,
	onDay,
	type Plan,
	packPlan,
	portionOf,
	portionsOf,
	RETURNS_A_DAY,
	readPlan,
	recited,
	setUp,
} from '../../src/lib/plan.ts';
import type { MushafIndex } from '../../src/lib/types.ts';

const idx: MushafIndex = JSON.parse(readFileSync('public/data/index.json', 'utf8'));
const D = 20_000;
const upTo = (n: number, from = 1) => Array.from({ length: n }, (_, i) => from + i);
const known = (ps: number[], weak: number[] = [], shaky: number[] = []) =>
	new Map(
		ps.map((p): [number, Firmness] => [p, weak.includes(p) ? 'weak' : shaky.includes(p) ? 'shaky' : 'firm']),
	);
const start = (ps: number[], pace = 30, weak: number[] = [], shaky: number[] = []) =>
	setUp(known(ps, weak, shaky), pace, D, undefined, idx);
const say = (plan: Plan, day: number, ps: number[], firmness: Firmness = 'firm') =>
	recited(
		plan,
		ps.map((p) => ({ p, day, how: 'hand', firmness })),
		idx,
	);
const due = (plan: Plan, day: number) => dueOn(plan, day, idx);
/** recites all that is due that day */
const live = (plan: Plan, day: number, firmness?: Firmness) => {
	const p = onDay(plan, day, idx);
	const { portion, weak } = due(p, day);
	return say(p, day, [...portion, ...weak], firmness);
};

test('the whole Quran goes by juzʾ in 30 days, by the seven manazil in 7, and evenly otherwise', () => {
	const of = (pace: number) => portionsOf(start(upTo(604), pace), idx);
	expect(of(30).map((ps) => ps[0])).toEqual(upTo(30).map((j) => idx.pages.find((x) => x.juz === j)!.p));
	expect(of(7).map((ps) => ps[0])).toEqual([1, 106, 208, 282, 367, 446, 518]);
	for (const pace of [7, 10, 30, 45]) {
		expect(of(pace)).toHaveLength(pace);
		expect(of(pace).flat()).toEqual(upTo(604));
	}
	const sizes = of(10).map((ps) => ps.length);
	expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
});

test('a few pages come round a page a day', () => {
	const some = [3, 9, 40];
	expect(portionsOf(start(some), idx)).toEqual([[3], [9], [40]]);
	expect(portionsOf(start([]), idx)).toEqual([]);
	expect(due(start([]), D)).toEqual({ portion: [], weak: [] });
	expect(onDay(start([]), D + 1, idx).at).toBe(1);
});

test('every page comes round once in a rotation, however firm', () => {
	let plan = start(upTo(604));
	for (let d = 0; d < 30; d++) plan = live(plan, D + d);
	expect(Object.values(plan.pages).every((x) => x.passes.length === 1)).toBe(true);
	plan = onDay(plan, D + 30, idx);
	expect(due(plan, D + 30).portion[0]).toBe(1);
	expect(due(plan, D + 30).portion).toHaveLength(21);
});

test('the next portion waits for the next day, and an unfinished one for as long as it takes', () => {
	let plan = say(start(upTo(604)), D, upTo(15));
	expect(due(plan, D).portion).toEqual(upTo(6, 16));
	plan = onDay(plan, D + 9, idx);
	expect(due(plan, D + 9).portion).toEqual(upTo(6, 16));
	plan = say(plan, D + 9, upTo(6, 16));
	expect(due(onDay(plan, D + 9, idx), D + 9).portion).toEqual([]);
	expect(due(onDay(plan, D + 10, idx), D + 10).portion[0]).toBe(22);
	expect(due(onDay(plan, D + 40, idx), D + 40).portion[0], 'days away skip nothing').toBe(22);
});

test('weak pages return early, a few a day; shaky ones wait', () => {
	const weak = upTo(12, 300);
	let plan = start(upTo(604), 30, weak, [400]);
	expect(due(plan, D).weak).toEqual([]);
	const seen = new Set<number>();
	for (let d = 1; d <= 3; d++) {
		plan = onDay(plan, D + d, idx);
		const now = due(plan, D + d).weak;
		expect(now.length).toBeLessThanOrEqual(RETURNS_A_DAY);
		for (const p of now) seen.add(p);
		plan = say(plan, D + d, now.slice(0, 2));
		expect(due(plan, D + d).weak.length, 'what is done leaves no room for more').toBeLessThanOrEqual(
			RETURNS_A_DAY - Math.min(2, now.length),
		);
		plan = live(plan, D + d);
		expect(due(plan, D + d).weak).toEqual([]);
	}
	expect([...seen].sort()).toEqual(weak);
	expect(seen.has(400)).toBe(false);
});

test('a weak page of the portion is not asked for twice', () => {
	const plan = start(upTo(604), 30, [5]);
	expect(due(plan, D + 1).portion).toContain(5);
	expect(due(plan, D + 1).weak).toEqual([]);
	const after = say(plan, D + 1, [5]);
	expect(due(after, D + 1)).toEqual({ portion: upTo(21).filter((p) => p !== 5), weak: [] });
});

test('a page the reader never said they know is not taken in', () => {
	expect(say(start([1, 2]), D, [300]).pages[300]).toBeUndefined();
});

test('changing the plan keeps what is known, and goes on from the same page', () => {
	let plan = start(upTo(604));
	for (let d = 0; d < 5; d++) plan = live(plan, D + d);
	plan = say(onDay(plan, D + 5, idx), D + 5, [102, 103]);
	const next = setUp(
		known(
			upTo(604).filter((p) => p > 50),
			[200],
		),
		15,
		D + 5,
		plan,
		idx,
	);
	expect(due(next, D + 5).portion[0]).toBe(104);
	expect(next.pages[60]).toBe(plan.pages[60]);
	expect(next.pages[20]).toBeUndefined();
	expect(next.pages[200].back).toEqual({ step: 0, due: D + 6 });
	const same = setUp(known(upTo(604)), 30, D + 5, plan, idx);
	expect(due(same, D + 5)).toEqual(due(plan, D + 5));
	expect(portionOf(plan, idx)[0]).toBe(102);
	expect(portionOf(same, idx)[0], 'what was recited before is not of it').toBe(104);
});

test('a plan changed to end before the page the reader had come to begins again', () => {
	let plan = start(upTo(604));
	for (let d = 0; d < 20; d++) plan = live(plan, D + d);
	const next = setUp(known(upTo(40)), 4, D + 20, plan, idx);
	expect(due(next, D + 20).portion).toEqual(upTo(10));
	expect(due(onDay(live(next, D + 20), D + 21, idx), D + 21).portion).toEqual(upTo(10, 11));
});

test('it is read back as it was kept, and nonsense is no plan', () => {
	let plan = start(upTo(604), 7, [50]);
	for (let d = 0; d < 3; d++) plan = live(plan, D + d, 'shaky');
	expect(readPlan(JSON.stringify(packPlan(plan)))).toEqual(plan);
	for (const x of [null, '', '{', '4', '[]', '{"v":2}', '{"v":1,"since":5,"pages":{}}'])
		expect(readPlan(x)).toBeUndefined();
	expect(readPlan('{"v":1,"since":5,"pace":-3,"at":9999,"pages":{"4":[0,0,[]]}}')).toMatchObject({
		pace: 30,
		at: 1,
	});
});

test('twelve passes of every page fit well inside what a browser keeps', () => {
	let plan = start(upTo(604), 7);
	for (let d = 0; d < 7 * 13; d++) plan = live(plan, D + d);
	expect(JSON.stringify(packPlan(plan)).length).toBeLessThan(200_000);
});
