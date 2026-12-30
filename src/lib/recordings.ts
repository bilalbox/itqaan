// The recordings of a qari: what a page of the mushaf needs to be recited, and how it comes to be on this device. Playing one is
// qari.svelte.ts; fetching all of them at once is in offline.svelte.ts.
import { CACHE, keepAll, recited, through } from './caches.ts';
import { asset, ayatOf, pageOfAyah, timesFile } from './data.ts';
import { PAGES } from './prefs.svelte.ts';
import { BASMALA, fileOf, opens, type Qari } from './qaris.ts';
import {
	byAyah,
	endsAt,
	filesOf,
	isKept,
	keepSura,
	numbers,
	sura,
	surasFile,
	wholeSuras,
} from './surahs.svelte.ts';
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

/** An ayah in a recording: its own, or that of its sura. Times are in seconds there, and those of its words in hundredths here. */
export interface Said {
	blob: Blob;
	begins: number;
	ends: number;
	/** where the basmala before it begins, in the same recording; null: it is not in it */
	basmala: number | null;
	at: (word: number) => number;
	word: (at: number) => number;
	/** of its words, where they are not those of its own recording */
	times?: number[];
}
/** An ayah to be heard by itself: from its sura if that is on this device, or else from its own recording, which is soon here, if it has one. */
export async function said(qari: Qari, k: AyahKey): Promise<Said> {
	const [s, a] = numbers(k);
	if (!byAyah(qari) || (await isKept(qari, s))) {
		const { blob, starts, speed: of, words } = await sura(qari, s);
		const speed = of(a);
		const begins = starts[a - 1] / 100;
		return {
			blob,
			begins,
			ends: endsAt(starts, a),
			basmala: opens(k) ? 0 : null,
			at: (word) => begins + (word * speed) / 100,
			word: (at) => ((at - begins) * 100) / speed,
			times: words[k],
		};
	}
	return {
		blob: await recording(qari, k),
		begins: 0,
		ends: Infinity,
		basmala: null,
		at: (word) => word / 100,
		word: (at) => at * 100,
	};
}

/** All that is needed to hear a page without a connection. */
export async function filesToKeep(qari: Qari, p: number): Promise<[cache: string, file: string][]> {
	if (!wholeSuras(qari)) return filesFor(qari, p);
	const files = await Promise.all(surasOn(p).map((s) => filesOf(qari, s)));
	return [
		[CACHE.data, asset(timesFile(qari, p))],
		[CACHE.data, asset(surasFile(qari))],
		...files.flat().map((file): [string, string] => [recited(qari), file]),
	];
}
const surasOn = (p: number) => [...new Set(ayatOf(p).map((k) => numbers(k)[0]))];

let ahead: AbortController | null = null;
/**
 * Keeps the rest of a page and the next one, several files at a time, so that a lost connection does not cut the recitation
 * short. In place of what was being kept before; what cannot be fetched is asked for again when it is played.
 */
export async function keepAhead(qari: Qari, k: AyahKey): Promise<void> {
	keepNoMore();
	const mine = new AbortController();
	ahead = mine;
	const p = pageOfAyah(k);
	try {
		if (wholeSuras(qari)) {
			// nothing more of what is on these pages, if it is here already
			const on = [...surasOn(p), ...(p < PAGES ? surasOn(p + 1) : [])];
			if ((await Promise.all(on.map((s) => isKept(qari, s)))).every(Boolean)) return;
			if (!byAyah(qari)) {
				for (const s of new Set(on)) if (!mine.signal.aborted) await keepSura(qari, s);
				return;
			}
		}
		await keepAll([...filesFor(qari, p, k), ...(p < PAGES ? filesFor(qari, p + 1) : [])], mine.signal);
	} catch {}
}
/** Stops keeping ahead. */
export function keepNoMore() {
	ahead?.abort();
	ahead = null;
}
