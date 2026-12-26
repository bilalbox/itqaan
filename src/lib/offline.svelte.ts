// Reading without a connection: the service worker keeps every page that was opened, and the settings can fetch all the rest.
import { CACHE, OLD_CACHES, recited } from './caches.ts';
import { asked, asset, ayatOf, indonesianFile, timesFile } from './data.ts';
import { PAGES, prefs } from './prefs.svelte.ts';
import { BASMALA, fileOf, opens, QARIS, type Qari } from './qaris.ts';

const AT_ONCE = 6;

/** what a page needs, by the cache each file belongs in */
type Files = (p: number) => [string, string][];
const pages: Files = (p) => [
	[CACHE.data, asset(`data/p${p}.json`)],
	[CACHE.fonts, asset(`fonts/p${p}.woff2`)],
	...(prefs.lang === 'id' ? [[CACHE.data, asset(indonesianFile(p))] as [string, string]] : []),
	...(prefs.tajwid ? [[CACHE.fonts, asset(`fonts/t${p}.woff2`)] as [string, string]] : []),
];

const recitation =
	(qari: Qari): Files =>
	(p) => {
		const ayat = ayatOf(p);
		return [
			[CACHE.data, asset(timesFile(qari, p))],
			...(ayat.some(opens) ? [BASMALA, ...ayat] : ayat).map((k): [string, string] => [
				recited(qari),
				fileOf(qari, k),
			]),
		];
	};

class Offline {
	/** this browser can keep pages, and this copy of itqaan does */
	able = $state(false);
}
export const offline = new Offline();

/** Something for each of the 604 pages, all of which can be kept on this device. */
class Kept {
	state = $state<'idle' | 'getting' | 'full' | 'failed'>('idle');
	/** pages that open without a connection */
	saved = $state(0);
	/** something is kept, if not yet for a whole page */
	any = $state(false);
	#stop: AbortController | null = null;
	#files: Files;
	#caches: string[];

	constructor(files: Files, names: string[]) {
		this.#files = files;
		this.#caches = names;
	}

	async #missing(): Promise<number[]> {
		const have = new Set<string>();
		for (const name of this.#caches) {
			const kept = await (await caches.open(name)).keys();
			for (const r of kept) have.add(r.url);
			this.any = kept.length > 0; // the last is its own
		}
		const all = Array.from({ length: PAGES }, (_, i) => i + 1);
		return all.filter((p) => this.#files(p).some(([, file]) => !have.has(new URL(file, location.href).href)));
	}
	async count() {
		if (!offline.able || this.state === 'getting') return;
		this.saved = PAGES - (await this.#missing()).length;
	}
	async download() {
		if (this.state === 'getting') return;
		this.state = 'getting';
		const stop = new AbortController();
		this.#stop = stop;
		void navigator.storage?.persist?.(); // asks the browser not to clear it when space runs short
		try {
			const left = await this.#missing();
			this.saved = PAGES - left.length;
			const get = async () => {
				for (let p = left.shift(); p !== undefined; p = left.shift()) {
					for (const [name, file] of this.#files(p)) {
						const cache = await caches.open(name);
						if (await cache.match(file)) continue;
						const r = await fetch(file, { signal: stop.signal });
						if (!r.ok) throw Error(`${file}: ${r.status}`);
						await cache.put(file, r);
					}
					this.saved++;
				}
			};
			await Promise.all(Array.from({ length: AT_ONCE }, get));
			this.state = 'idle';
		} catch (e) {
			const stopped = stop.signal.aborted;
			stop.abort(); // the others need not go on
			this.state = stopped ? 'idle' : (e as Error).name === 'QuotaExceededError' ? 'full' : 'failed';
		}
	}
	stop() {
		this.#stop?.abort();
	}
	/** Lets go of what no other page or part of itqaan uses: its last cache. */
	async remove() {
		await caches.delete(this.#caches.at(-1)!);
		this.state = 'idle';
		await this.count();
	}
}
export const mushaf = new Kept(pages, [CACHE.data, CACHE.fonts]);
export const recitations = Object.fromEntries(
	QARIS.map(({ id }) => [id, new Kept(recitation(id), [CACHE.data, recited(id)])]),
) as Record<Qari, Kept>;

/** Starts the service worker. A new version takes over the next time itqaan is opened, never in the middle of a recitation. */
export function keepOffline() {
	if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
	offline.able = 'caches' in window;
	if (offline.able) for (const name of OLD_CACHES) void caches.delete(name);
	const first = !navigator.serviceWorker.controller;
	navigator.serviceWorker.addEventListener('controllerchange', () => {
		// on the first visit the page was drawn before anything was being kept: ask again for what it used
		if (first) for (const file of asked) fetch(file).catch(() => {});
	});
	navigator.serviceWorker.register(asset('sw.js')).catch((e) => console.warn('offline:', e));
}
