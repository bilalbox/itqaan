// The recordings of whole suras: where an ayah is in them, and how they are put together from their pieces.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { loadIndex } from '../../src/lib/data.ts';
import { byAyah, QARIS } from '../../src/lib/qaris.ts';
import { filesToKeep, keepAhead, said } from '../../src/lib/recordings.ts';
import { ayahAt, beginsAt, endsAt, isKept, keepSura, runEnd, sura } from '../../src/lib/surahs.svelte.ts';

const starts = [800, 1700, 2300];
test('the ayah being recited is the last that has begun; the basmala is of the first', () => {
	expect([0, 799, 800, 1699, 1700, 2300, 9999].map((at) => ayahAt(starts, at))).toEqual([
		1, 1, 1, 1, 2, 3, 3,
	]);
});
test('an ayah is heard from its beginning, the first with the basmala, to the beginning of the next', () => {
	expect([1, 2, 3].map((a) => beginsAt(starts, a))).toEqual([0, 17, 23]);
	expect([1, 2, 3].map((a) => endsAt(starts, a))).toEqual([17, 23, Infinity]);
});
test('ayat are recited on to the end of their sura, or of what was asked for', () => {
	const ayat = ['112:3', '112:4', '113:1', '113:2'];
	expect([0, 1, 2, 3].map((n) => runEnd(ayat, n))).toEqual([1, 1, 3, 3]);
});
test('there are whole suras of every qari, and of Saber nothing else', () => {
	for (const { id, mb } of QARIS) {
		const { bytes } = JSON.parse(readFileSync(`public/data/${id}/surahs.json`, 'utf8')) as {
			bytes: number[];
		};
		expect(bytes, id).toHaveLength(114);
		expect(Math.round(bytes.reduce((a, b) => a + b) / 1e6), `${id}, as the settings say`).toBe(mb);
	}
	expect(QARIS.filter(({ id }) => !byAyah(id)).map(({ id }) => id)).toEqual(['saber']);
});

let asked: string[];
let lost: string | null;
beforeEach(() => {
	asked = [];
	lost = null;
	const kept = new Map<string, Response>();
	vi.stubGlobal('caches', {
		open: async () => ({
			match: async (file: string) => kept.get(file)?.clone(),
			put: async (file: string, r: Response) => void kept.set(file, r),
		}),
	});
	vi.stubGlobal('fetch', async (file: string) => {
		if (file.endsWith('index.json')) return new Response(readFileSync('public/data/index.json'));
		if (file.endsWith('surahs.json'))
			return Response.json({
				piece: 2,
				bytes: [5, 3],
				starts: [starts, [10]],
				speeds: [0.995, [1.01]],
				words: { '1:3': [5, 9] },
			});
		if (file === lost) throw Error('offline');
		asked.push(file.split('/').at(-1)!);
		return new Response({ '001-0': 'ab', '001-1': 'cd', '001-2': 'e' }[file.slice(-9, -4)] ?? 'xy');
	});
});
afterEach(() => vi.unstubAllGlobals());

test('a sura is whole again, in order, and goes on from the pieces that had arrived', async () => {
	lost = 'https://suras.test/akhdar/pieces/001-1.m4a';
	await expect(sura('akhdar', 1)).rejects.toThrow('offline');
	await vi.waitFor(() => expect(asked).toEqual(['001-0.m4a', '001-2.m4a']));
	lost = null;
	const it = await sura('akhdar', 1);
	expect(await it.blob.text()).toBe('abcde');
	expect([it.starts, it.speed(2)]).toEqual([starts, 0.995]);
	expect((await sura('akhdar', 2)).speed(1), 'where it is not the same all along').toBe(1.01);
	expect(asked.slice(0, 3)).toEqual(['001-0.m4a', '001-2.m4a', '001-1.m4a']);
});
test('the next sura is kept ahead, and not fetched again', async () => {
	await keepSura('akhdar', 2);
	expect(asked).toEqual(['002-0.m4a', '002-1.m4a']);
	await sura('akhdar', 2);
	expect(asked).toHaveLength(2);
});

test('an ayah by itself is taken from its sura once that is here, and until then from its own recording', async () => {
	const own = await said('akhdar', '1:2');
	expect(asked).toEqual(['001002.mp3']);
	expect([own.begins, own.ends, own.at(150), own.word(1.5), own.basmala]).toEqual([
		0,
		Infinity,
		1.5,
		150,
		null,
	]);

	await keepSura('akhdar', 1);
	expect([await isKept('akhdar', 1), await isKept('akhdar', 2)]).toEqual([true, false]);
	const n = asked.length;
	const it = await said('akhdar', '1:2');
	expect(await it.blob.text()).toBe('abcde');
	expect([it.begins, it.ends]).toEqual([17, 23]);
	expect(it.at(100), 'its words come as much sooner as the sura is faster').toBeCloseTo(17.995);
	expect(it.word(17.995)).toBeCloseTo(100);
	expect([it.times, (await said('akhdar', '1:3')).times], 'only where they differ').toEqual([
		undefined,
		[5, 9],
	]);
	expect(asked).toHaveLength(n);
});
test('the first ayah of a sura has the basmala before it in the same recording', async () => {
	await keepSura('akhdar', 2);
	const it = await said('akhdar', '2:1');
	expect([it.basmala, it.begins]).toEqual([0, 0.1]);
});
test('to keep a page is to keep the suras on it, and when their ayat begin', async () => {
	await loadIndex();
	expect((await filesToKeep('akhdar', 1)).map(([, file]) => file.split('/').at(-1))).toEqual([
		'p1.json',
		'surahs.json',
		'001-0.m4a',
		'001-1.m4a',
		'001-2.m4a',
	]);
});
test('nothing more is kept ahead of what is in a sura that is here', async () => {
	await loadIndex();
	await keepSura('akhdar', 2);
	const n = asked.length;
	await keepAhead('akhdar', '2:6');
	expect(asked).toHaveLength(n);
});

test('who has no recordings of single ayat is heard from the sura, fetched for it', async () => {
	const it = await said('saber', '1:2');
	expect(asked).toEqual(['001-0.m4a', '001-1.m4a', '001-2.m4a']);
	expect(it.begins).toBe(17);
});
