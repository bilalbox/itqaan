// What of a qari is kept on this device: with a cache in memory, and recordings that are only their names.
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { keep, recited } from '../../src/lib/caches.ts';
import { loadIndex, pageOfAyah } from '../../src/lib/data.ts';
import { filesFor, keepAhead, keepNoMore, recording } from '../../src/lib/recordings.ts';

let asked: string[] = [];
let kept: Map<string, Map<string, Response>>;
let full = false;
let during = () => {};
const name = (file: string) => file.split('/').at(-1)!.replace('.mp3', '');
const names = () => [...(kept.get(recited('akhdar'))?.keys() ?? [])].map(name);

beforeAll(async () => {
	vi.stubGlobal('fetch', async () => new Response(readFileSync('public/data/index.json')));
	await loadIndex();
});
beforeEach(() => {
	asked = [];
	kept = new Map();
	full = false;
	during = () => {};
	vi.stubGlobal('fetch', async (file: string, o?: { signal?: AbortSignal }) => {
		asked.push(file);
		during();
		o?.signal?.throwIfAborted();
		return new Response(name(file));
	});
	vi.stubGlobal('caches', {
		async open(cache: string) {
			const files = kept.get(cache) ?? new Map<string, Response>();
			kept.set(cache, files);
			return {
				match: async (file: string) => files.get(file)?.clone(),
				async put(file: string, r: Response) {
					if (full) throw new DOMException('no room', 'QuotaExceededError');
					files.set(file, new Response(await r.text()));
				},
			};
		},
	});
});
afterEach(() => vi.unstubAllGlobals());

test('a page needs its timings, its ayat, and the basmala if a sura opens on it', () => {
	const of = (p: number, from?: string) => filesFor('akhdar', p, from).map(([, file]) => name(file));
	expect(of(49)).toEqual(['p49.json', '002283', '002284', '002285', '002286']);
	expect(of(50).slice(0, 3)).toEqual(['p50.json', '001001', '003001']);
	expect(of(50, '3:8'), 'no sura opens in the rest of it').toEqual(['p50.json', '003008', '003009']);
	expect(
		filesFor('akhdar', 49)
			.map(([cache]) => cache)
			.slice(0, 2),
	).toEqual(['itqaan-data', 'itqaan-qari-akhdar']);
});
test('the rest of the page and the next are kept, and fetched once', async () => {
	expect(pageOfAyah('2:286')).toBe(49);
	await keepAhead('akhdar', '2:286');
	expect(names()).toEqual(['002286', '001001', ...Array.from({ length: 9 }, (_, i) => `00300${i + 1}`)]);
	const n = asked.length;
	await keepAhead('akhdar', '2:286');
	expect(await (await recording('akhdar', '1:1')).text()).toBe('001001');
	expect(asked).toHaveLength(n);
});
test('nothing after the last page', async () => {
	await keepAhead('akhdar', '114:6');
	expect(names()).toEqual(['114006']);
});
test('it stops when told, or when something else is to be kept', async () => {
	during = () => asked.length === 4 && keepNoMore();
	await keepAhead('akhdar', '2:283');
	expect(names()).toEqual(['002283', '002284']);
	during = () => {};
	const first = keepAhead('akhdar', '2:283');
	await keepAhead('akhdar', '114:6');
	await first;
	expect(names()).toEqual(['002283', '002284', '114006']);
});
test('with no room a recording plays all the same; a download fails', async () => {
	full = true;
	expect(await (await recording('akhdar', '2:58')).text()).toBe('002058');
	await expect(keep('a', 'b')).rejects.toThrow('no room');
});
test('without a connection only what is kept can be had', async () => {
	await recording('akhdar', '2:58');
	during = () => {
		throw Error('offline');
	};
	expect(await (await recording('akhdar', '2:58')).text()).toBe('002058');
	await expect(recording('akhdar', '2:59')).rejects.toThrow('offline');
	await keepAhead('akhdar', '2:58');
});
