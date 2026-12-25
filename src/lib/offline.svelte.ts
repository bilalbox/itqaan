// Reading without a connection: the service worker keeps every page that was opened, and the settings can fetch all the rest.
import { CACHE, OLD_CACHES } from './caches.ts';
import { asked, asset, indonesianFile } from './data.ts';
import { PAGES, prefs } from './prefs.svelte.ts';

const AT_ONCE = 6;

/** the files a page is read from, by the cache each belongs in */
const filesOf = (p: number): [string, string][] => [
	[CACHE.data, asset(`data/p${p}.json`)],
	[CACHE.fonts, asset(`fonts/p${p}.woff2`)],
	...(prefs.lang === 'id' ? [[CACHE.data, asset(indonesianFile(p))] as [string, string]] : []),
	...(prefs.tajwid ? [[CACHE.fonts, asset(`fonts/t${p}.woff2`)] as [string, string]] : []),
];

class Offline {
	/** this browser can keep pages, and this copy of itqaan does */
	able = $state(false);
	state = $state<'idle' | 'getting' | 'full' | 'failed'>('idle');
	/** pages that open without a connection */
	saved = $state(0);
	#stop: AbortController | null = null;

	async #missing(): Promise<number[]> {
		const have = new Set<string>();
		for (const name of [CACHE.data, CACHE.fonts])
			for (const r of await (await caches.open(name)).keys()) have.add(new URL(r.url).pathname);
		const all = Array.from({ length: PAGES }, (_, i) => i + 1);
		return all.filter((p) => filesOf(p).some(([, file]) => !have.has(file)));
	}
	async count() {
		if (!this.able || this.state === 'getting') return;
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
					for (const [name, file] of filesOf(p)) {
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
}
export const offline = new Offline();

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
