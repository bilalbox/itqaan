// The plan and the pages that wait, as two tabs share them, and where + leads.
import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import type { Firmness } from '../../src/lib/passes.ts';
import { onDevice } from './device.ts';

vi.stubGlobal('fetch', async (path: string) => new Response(readFileSync(`public${path}`)));
const [A, B] = [603, 604];
const firm = (...ps: number[]) => new Map(ps.map((p): [number, Firmness] => [p, 'firm']));

/** itqaan opened in another tab */
async function tab() {
	vi.resetModules();
	vi.stubGlobal('fetch', async (path: string) => new Response(readFileSync(`public${path}`)));
	const { ayatOf, loadIndex } = await import('../../src/lib/data.ts');
	await loadIndex();
	const { planning } = await import('../../src/lib/planning.svelte.ts');
	const { reciting } = await import('../../src/lib/reciting.ts');
	const sizes = await import('../../src/lib/data.ts');
	for (const p of [A, B]) await sizes.pageData(p);
	const say = (p: number) => {
		for (const k of ayatOf(p))
			reciting.now.heard(Array.from({ length: sizes.ayahSize(k) }, (_, w) => ({ type: 'word', k, w })));
	};
	return {
		planning,
		reciting,
		say,
		/** recites a page, and is done */
		recite(p: number) {
			say(p);
			reciting.begin();
		},
		told: () => {
			for (const key of ['itqaan-plan', 'itqaan-recited']) dispatch(key);
		},
	};
}
/** the tabs open now are told that something was changed */
let heeding: ((e: { key: string }) => void)[] = [];
const dispatch = (key: string) => {
	for (const f of heeding) f({ key });
};
function browser() {
	const storage = onDevice();
	heeding = [];
	vi.stubGlobal('addEventListener', (_: string, f: (e: { key: string }) => void) => heeding.push(f));
	return storage;
}
const pages = (xs: { p: number }[]) => xs.map((x) => x.p).sort();
const passes = (t: Awaited<ReturnType<typeof tab>>, p: number) => t.planning.record(p)!.passes.length;

test('pages recited in two tabs all wait, and are asked about in both', async () => {
	browser();
	const one = await tab();
	one.planning.set(firm(A, B), 30);
	const two = await tab();
	one.recite(A);
	two.recite(B);
	one.told();
	expect(pages(one.planning.waiting)).toEqual([A, B]);
	expect(pages(two.planning.waiting)).toEqual([A, B]);
});

test('what was answered in one tab is no longer asked in the other, and is one pass', async () => {
	browser();
	const one = await tab();
	one.planning.set(firm(A, B), 30);
	const two = await tab();
	one.recite(A);
	one.told();
	one.planning.ask();
	two.planning.ask();
	one.planning.keep(firm(A));
	two.planning.keep(firm(A)); // at the same moment, before it is told
	expect(passes(two, A)).toBe(1);
	one.told();
	expect([one.planning.asking, two.planning.asking]).toEqual([false, false]);
	expect(passes(one, A)).toBe(1);
});

test('the question goes away when another tab has answered it', async () => {
	browser();
	const one = await tab();
	one.planning.set(firm(A), 30);
	const two = await tab();
	one.recite(A);
	one.told();
	two.planning.ask();
	expect(two.planning.asking).toBe(true);
	one.planning.keep(firm(A));
	one.told();
	expect(two.planning.asking).toBe(false);
});

test('pages recited elsewhere are kept, and those recited here go on waiting', async () => {
	browser();
	const one = await tab();
	one.planning.set(firm(A, B), 1);
	one.recite(A);
	one.planning.elsewhere();
	expect(pages(one.planning.asked)).toEqual([A, B]);
	one.planning.later();
	expect(pages(one.planning.asked)).toEqual([A]);
	one.planning.elsewhere();
	one.planning.keep(firm(B));
	expect(pages(one.planning.waiting)).toEqual([A]);
	expect(passes(one, B)).toBe(1);
});

test('what was secured when the page was hidden is found again, and counts once if the recitation went on', async () => {
	browser();
	const one = await tab();
	one.planning.set(firm(A, B), 30);
	one.reciting.now.peek('112:1', 0);
	one.recite(B);
	expect(one.planning.waiting[0].misses.peeks).toBe(1);
	one.reciting.now.peek('112:1', 1);
	one.say(B);
	one.reciting.hidden();
	const killed = await tab(); // as if it had been closed there
	expect(killed.planning.waiting.map((x) => [x.p, x.misses.peeks])).toEqual([[B, 2]]);
	one.reciting.seen();
	expect(one.planning.waiting.map((x) => [x.p, x.misses.peeks])).toEqual([[B, 1]]);
	one.reciting.begin();
	expect(one.planning.waiting.map((x) => [x.p, x.misses.peeks])).toEqual([[B, 2]]);
});

test('what is judged only once the page is hidden is secured too, and counts once', async () => {
	browser();
	const one = await tab();
	one.planning.set(firm(A, B), 30);
	const { promise, resolve } = Promise.withResolvers<void>();
	one.say(A);
	one.reciting.hidden();
	one.reciting.judges(promise);
	const { now } = one.reciting;
	one.reciting.end(); // Done was pressed, and the page put away at once
	expect(pages(one.planning.waiting)).toEqual([A]);
	now.peek('112:1', 0); // stands for what the last take brings
	resolve();
	await vi.waitFor(() => expect(one.planning.waiting).toHaveLength(1));
	one.say(B);
	one.reciting.hidden();
	expect(pages((await tab()).planning.waiting)).toEqual([A, B]);
	one.reciting.seen();
	expect(pages(one.planning.waiting)).toEqual([A]);
});

test('+ leads along the route to what is still hidden, and to what was passed over before it is over', async () => {
	browser();
	const { reciting, say } = await tab();
	expect(reciting.after([A])).toBeNull();
	reciting.begin([602, A, B]);
	expect([reciting.after([602]), reciting.after([A]), reciting.after([B])]).toEqual([A, B, 602]);
	say(A);
	expect(reciting.after([602])).toBe(B);
	reciting.end();
	expect(reciting.route).toBeNull();
});
