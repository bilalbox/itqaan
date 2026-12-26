// The recordings of a qari: what a page of the mushaf needs to be recited, and how it comes to be on this device. Playing one is
// qari.svelte.ts; fetching all of them at once is in offline.svelte.ts.
import { CACHE, keep, recited, through } from './caches.ts';
import { asset, ayatOf, pageOfAyah, timesFile } from './data.ts';
import { PAGES } from './prefs.svelte.ts';
import { BASMALA, fileOf, opens, type Qari } from './qaris.ts';
import type { AyahKey } from './types.ts';

/** What it takes to recite a page, or the rest of it from an ayah on: each file, after the cache it belongs in. */
export function filesFor(qari: Qari, p: number, from?: AyahKey): [cache: string, file: string][] {
	const page = ayatOf(p);
	const ayat = from ? page.slice(page.indexOf(from)) : page;
	return [
		[CACHE.data, asset(timesFile(qari, p))],
		...(ayat.some(opens) ? [BASMALA, ...ayat] : ayat).map((k): [string, string] => [
			recited(qari),
			fileOf(qari, k),
		]),
	];
}
/** An ayah's recording: the one kept on this device, or else fetched and kept. */
export async function recording(qari: Qari, k: AyahKey): Promise<Blob> {
	return (await through(recited(qari), fileOf(qari, k))).blob();
}

let ahead: AbortController | null = null;
/**
 * Keeps the rest of a page and the next one, so that a lost connection does not cut the recitation short. In place of what was
 * being kept before; what cannot be fetched is asked for again when it is played.
 */
export async function keepAhead(qari: Qari, k: AyahKey): Promise<void> {
	keepNoMore();
	const mine = new AbortController();
	ahead = mine;
	const p = pageOfAyah(k);
	try {
		for (const [cache, file] of [...filesFor(qari, p, k), ...(p < PAGES ? filesFor(qari, p + 1) : [])]) {
			if (mine.signal.aborted) return;
			await keep(cache, file, mine.signal);
		}
	} catch {}
}
/** Stops keeping ahead. */
export function keepNoMore() {
	ahead?.abort();
	ahead = null;
}
