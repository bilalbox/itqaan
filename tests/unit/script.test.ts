// The script of a listening, on the real pages 9 to 13: where the follower is pointed, when to turn, and what a page that will
// not load or a late answer does.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Recitation } from '../../src/lib/recitation.ts';
import { Script } from '../../src/lib/script.ts';
import type { PageData } from '../../src/lib/types.ts';
import { Weak } from '../../src/lib/weak.svelte.ts';
import type { Event } from '../../src/listen/listener.ts';

const pages = new Map(
	[9, 10, 11, 12, 13].map((p) => [p, JSON.parse(readFileSync(`public/data/p${p}.json`, 'utf8')) as PageData]),
);
const ayahs = (p: number) => Object.keys(pages.get(p)!.v);
const count = (p: number) => Object.values(pages.get(p)!.v).reduce((n, v) => n + v.w.length, 0);
/** words i up to j, heard as written */
const words = (i: number, j: number): Event[] =>
	Array.from({ length: j - i }, (_, n) => ({ type: 'word', i: i + n }));

function begin() {
	const off = new Set<number>();
	const slow = new Map<number, () => void>();
	const size = (k: string) => [...pages.values()].find((d) => d.v[k])!.v[k].w.length;
	const recitation = new Recitation(new Weak(), size);
	const script = new Script(
		async (p) => {
			if (off.has(p)) throw Error('offline');
			if (slow.has(p)) await new Promise<void>((ok) => slow.set(p, ok));
			return pages.get(p)!;
		},
		recitation,
		async () => {},
	);
	return { script, recitation, off, slow };
}
const here = () => true;

test('the script runs from the pages on screen over the one after them', async () => {
	const { script } = begin();
	const x = (await script.aim([9]))!;
	expect(x.words).toHaveLength(count(9) + count(10));
	expect([script.follows([9]), script.follows([10]), script.next()]).toEqual([true, false, 0]);
});

test('a page wholly recited turns after a moment, and reading goes on', async () => {
	const { script } = begin();
	await script.aim([9]);
	expect(script.heard(words(0, count(9) - 1), () => ayahs(9)).turn).toBeNull();
	expect(script.heard(words(count(9) - 1, count(9)), () => ayahs(9)).turn).toBe('soon');
	const more = (await script.onward('soon', [9], here))!;
	expect(more.words).toHaveLength(count(11));
	expect([script.follows([10]), script.next()]).toEqual([true, count(9)]);
});

test('a word heard on the next page turns at once', async () => {
	const { script } = begin();
	await script.aim([9]);
	expect(script.heard(words(count(9), count(9) + 1), () => ayahs(9)).turn).toBe('now');
});

test('two pages open turn together', async () => {
	const { script } = begin();
	await script.aim([9, 10]);
	const more = (await script.onward('soon', [9, 10], here))!;
	expect(more.words).toHaveLength(count(12) + count(13));
	expect(script.follows([11])).toBe(true);
});

test('a next page that will not load is tried again', async () => {
	const { script, off } = begin();
	await script.aim([9]);
	off.add(11);
	expect(await script.onward('soon', [9], here)).toBeNull();
	off.clear();
	expect(await script.onward('soon', [9], here)).not.toBeNull();
});

test('no turn if the reader has gone', async () => {
	const { script } = begin();
	await script.aim([9]);
	expect(await script.onward('soon', [9], () => false)).toBeNull();
	expect(script.follows([9])).toBe(true);
});

test('older text that arrives last does not replace newer', async () => {
	const { script, slow } = begin();
	slow.set(10, () => {});
	const old = script.aim([9]); // held up at page 10
	await Promise.resolve();
	await Promise.resolve();
	const release = slow.get(10)!;
	slow.clear();
	expect(await script.aim([11])).not.toBeNull();
	release();
	expect(await old).toBeNull();
	expect(script.follows([11])).toBe(true);
});

test('a marked gap is not where the reader is pointed', async () => {
	const { script } = begin();
	await script.aim([9]);
	script.heard([...words(0, 2), { type: 'skip', i: 2 }, ...words(3, 4)], () => ayahs(9));
	expect(script.next()).toBe(4);
});

test('where an ayah ends, and where a word stands', async () => {
	const { script } = begin();
	await script.aim([9]);
	const n = pages.get(9)!.v['2:58'].w.length;
	expect([script.ends(n - 2), script.ends(n - 1), script.ends(count(9) + count(10) - 1)]).toEqual([
		null,
		'2:58',
		ayahs(10).at(-1),
	]);
	expect([script.find('2:59', 0), script.find('3:1', 0)]).toEqual([n, -1]);
});

test('an ayah passed over: they are pointed back to it, and no page turns until it is said', async () => {
	const { script } = begin();
	await script.aim([9]);
	const n = pages.get(9)!.v['2:58'].w.length;
	const m = pages.get(9)!.v['2:59'].w.length;
	const all = count(9);
	script.heard([...words(0, n), ...words(n + m, all)], () => ayahs(9));
	const gap: Event = { type: 'skip', i: n, n: m };
	expect(script.counts(gap), 'though nothing of that ayah was said').toBe(true);
	expect(script.heard([gap], () => ayahs(9)).asked).toMatchObject([{ k: '2:59', from: 0, about: 'passed' }]);
	expect([script.back(), script.next()]).toEqual([n, n]);
	expect(script.heard(words(all, all + 3), () => ayahs(9)).turn, 'they go on regardless').toBeNull();
	expect(script.heard(words(n, n + m), () => ayahs(9)).turn).toBe('soon');
	expect(script.back()).toBe(-1);
});
