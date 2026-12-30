// Reading without a connection: the service worker keeps every page that was opened, and the settings can fetch all the rest.
import { CACHE, keepAll, OLD_CACHES, recited } from './caches.ts';
import { asked, asset, indonesianFile } from './data.ts';
import { PAGES, prefs } from './prefs.svelte.ts';
import { QARIS, type Qari } from './qaris.ts';
import { filesToKeep } from './recordings.ts';
import { update } from './update.svelte.ts';

/** what a page needs, by the cache each file belongs in */
type Files = (p: number) => [string, string][] | Promise<[string, string][]>;
const pages: Files = (p) => [
	[CACHE.data, asset(`data/p${p}.json`)],
	[CACHE.fonts, asset(`fonts/p${p}.woff2`)],
	...(prefs.lang === 'id' ? [[CACHE.data, asset(indonesianFile(p))] as [string, string]] : []),
	...(prefs.tajwid ? [[CACHE.fonts, asset(`fonts/t${p}.woff2`)] as [string, string]] : []),
];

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

	/** what is not kept yet, for each page that lacks something */
	async #missing(): Promise<[string, string][][]> {
		const have = new Set<string>();
		for (const name of this.#caches) {
			const kept = await (await caches.open(name)).keys();
			for (const r of kept) have.add(r.url);
			this.any = kept.length > 0; // the last is its own
		}
		const lacks = ([, file]: [string, string]) => !have.has(new URL(file, location.href).href);
		const all = await Promise.all(Array.from({ length: PAGES }, (_, i) => this.#files(i + 1)));
		return all.map((files) => files.filter(lacks)).filter((x) => x.length);
	}
	async count() {
		if (!offline.able || this.state === 'getting') return;
		try {
			this.saved = PAGES - (await this.#missing()).length;
		} catch {} // what there is to keep is not known without a connection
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
			const lacking = left.map((files) => new Set(files.map(([, file]) => file)));
			// a sura is on many pages
			const each = new Map(left.flat().map((x) => [x[1], x]));
			await keepAll([...each.values()], stop.signal, (file) => {
				for (const page of lacking) if (page.delete(file) && !page.size) this.saved++;
			});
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
	QARIS.map(({ id }) => [id, new Kept((p) => filesToKeep(id, p), [CACHE.data, recited(id)])]),
) as Record<Qari, Kept>;

/** Starts the service worker. A new version takes over when the reader asks (update.svelte.ts), or once itqaan has been closed. */
export function keepOffline() {
	if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
	offline.able = 'caches' in window;
	if (offline.able) for (const name of OLD_CACHES) void caches.delete(name);
	const first = !navigator.serviceWorker.controller;
	navigator.serviceWorker.addEventListener('controllerchange', () => {
		// on the first visit the page was drawn before anything was being kept: ask again for what it used
		if (first) for (const file of asked) fetch(file).catch(() => {});
	});
	navigator.serviceWorker
		.register(asset('sw.js'))
		.then((registration) => update.watch(navigator.serviceWorker, registration, () => location.reload()))
		.catch((e) => console.warn('offline:', e));
}
