// What of a qari is kept on this device: with a cache in memory, and recordings that are only their names.
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { keep, recited } from '../../src/lib/caches.ts';
import { loadIndex, pageOfAyah } from '../../src/lib/data.ts';
import { recitations } from '../../src/lib/offline.svelte.ts';
import { filesFor, keepAhead, keepNoMore, recording } from '../../src/lib/recordings.ts';
import { pieceOf } from '../../src/lib/surahs.svelte.ts';

let asked: string[] = [];
let kept: Map<string, Map<string, Response>>;
let full = false;
/** what happens while a file is on its way */
let during: () => unknown = () => {};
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
		const table = /data\/\w+\/surahs\.json$/.exec(file);
		if (table) return new Response(readFileSync(`public/${table[0]}`)); // when the suras begin is not what is counted here
		o?.signal?.throwIfAborted();
		asked.push(file);
		await during();
		o?.signal?.throwIfAborted();
		return new Response(name(file));
	});
	vi.stubGlobal('caches', {
		async open(cache: string) {
			const files = kept.get(cache) ?? new Map<string, Response>();
			kept.set(cache, files);
			return {
				match: async (file: string) => files.get(file)?.clone(),
				keys: async () => [...files.keys()].map((file) => ({ url: new URL(file, 'http://localhost/').href })),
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
	expect(names().sort()).toEqual([
		'001001',
		'002286',
		...Array.from({ length: 9 }, (_, i) => `00300${i + 1}`),
	]);
	expect(new Set(asked).size, 'each is asked for once').toBe(asked.length);
	const n = asked.length;
	await keepAhead('akhdar', '2:286');
	expect(await (await recording('akhdar', '1:1')).text()).toBe('001001');
	expect(asked).toHaveLength(n);
});
test('several are fetched at once, and never more than six', async () => {
	let now = 0;
	let most = 0;
	during = async () => {
		most = Math.max(most, ++now);
		await new Promise((done) => setTimeout(done, 2));
		now--;
	};
	await keepAhead('akhdar', '2:286');
	expect(most).toBe(6);
});
test('a basmala that two pages open with is fetched once', async () => {
	await keepAhead('akhdar', '112:1');
	expect(asked.filter((x) => name(x) === '001001')).toHaveLength(1);
});
test('an ayah played while it is being kept ahead is not fetched again', async () => {
	let go = () => {};
	const held = new Promise<void>((done) => {
		go = done;
	});
	during = () => held;
	const ahead = keepAhead('akhdar', '114:1');
	await vi.waitFor(() => expect(asked.map(name)).toContain('114002'));
	const played = recording('akhdar', '114:2');
	go();
	expect(await (await played).text()).toBe('114002');
	await ahead;
	expect(asked.filter((x) => name(x) === '114002')).toHaveLength(1);
});
test('a file wanted by two at once is fetched once, and one giving up does not cost the other', async () => {
	const stop = new AbortController();
	during = () => new Promise((done) => setTimeout(done, 2));
	const [one, two] = await Promise.all([recording('akhdar', '2:58'), recording('akhdar', '2:58')]);
	expect([await one.text(), await two.text()]).toEqual(['002058', '002058']);
	expect(asked).toHaveLength(1);
	const gives = keep(recited('akhdar'), 'b', stop.signal);
	const goesOn = keep(recited('akhdar'), 'b');
	stop.abort();
	await expect(gives).rejects.toThrow();
	await goesOn;
	expect(names()).toContain('b');
});
test('nothing after the last page', async () => {
	await keepAhead('akhdar', '114:6');
	expect(names()).toEqual(['114006']);
});
test('when told to stop it starts no further file', async () => {
	let at = 0;
	during = () => {
		if (asked.length < 4 || at) return;
		keepNoMore();
		at = asked.length;
	};
	await keepAhead('akhdar', '2:283');
	expect(at).toBeGreaterThan(0);
	expect(asked).toHaveLength(at);
	expect(names()).not.toContain('003009');
});
test('a newer place replaces the older one', async () => {
	const first = keepAhead('akhdar', '2:283');
	await keepAhead('akhdar', '114:6');
	await first;
	expect(names()).toContain('114006');
	expect(names()).not.toContain('003009');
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

describe('all of a recitation', () => {
	beforeEach(() => {
		vi.stubGlobal('location', { href: 'http://localhost/' });
		vi.stubGlobal('navigator', {});
	});
	test('is fetched six pieces at a time, each once, and then only what is missing', async () => {
		let now = 0;
		let most = 0;
		during = async () => {
			most = Math.max(most, ++now);
			await new Promise((done) => setTimeout(done));
			now--;
		};
		const all = recitations.shuraim;
		await all.download();
		expect([all.state, all.saved]).toEqual(['idle', 604]);
		expect(most).toBe(6);
		const { bytes, piece } = JSON.parse(readFileSync('public/data/shuraim/surahs.json', 'utf8')) as {
			bytes: number[];
			piece: number;
		};
		expect(asked).toHaveLength(bytes.reduce((n, b) => n + Math.ceil(b / piece), 0) + 604);
		expect(new Set(asked).size).toBe(asked.length);

		const one = pieceOf('shuraim', 4, 1);
		expect(kept.get(recited('shuraim'))!.delete(one)).toBe(true);
		asked = [];
		await all.download();
		expect(asked).toEqual([one]);
		expect(all.saved).toBe(604);
	});
	test('says that there is no room, and asks for no more', async () => {
		full = true;
		const all = recitations.hudhaify;
		await all.download();
		expect(all.state).toBe('full');
		expect(asked.length).toBeLessThanOrEqual(6);
		expect(all.saved).toBe(0);
	});
	test('stops when told', async () => {
		const all = recitations.husary;
		during = () => asked.length === 40 && all.stop();
		await all.download();
		expect(all.state).toBe('idle');
		expect(asked.length).toBeLessThanOrEqual(45);
		expect(all.saved).toBeLessThan(40);
	});
});
