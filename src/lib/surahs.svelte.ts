// The recordings that are heard at length: a whole sura each, so that the room is heard on between two ayat and nothing has to begin
// anew. Each comes in pieces, to go on from where a download was cut off, and is played once it is all here.
import { recited, through } from './caches.ts';
import { asset, recent } from './data.ts';
import { QARIS, type Qari } from './qaris.ts';
import type { AyahKey } from './types.ts';

/** where they are put online (tools/build_surahs.py makes them). Without it every ayah is played from a recording of its own. */
const AT: string | undefined = import.meta.env.VITE_SURAHS;
/** whose there are, and the MB they come to */
const WHOLE: Partial<Record<Qari, number>> = {
	akhdar: 494,
	husary: 662,
	hudhaify: 444,
	shuraim: 286,
	saber: 451,
};
/** Can this qari be heard a whole sura at a time? */
export const wholeSuras = (qari: Qari) => !!AT && qari in WHOLE;
/** those who can be heard here */
export const heard = QARIS.filter(({ id, at }) => at || wholeSuras(id));
/** has he recordings of single ayat too? */
export const byAyah = (qari: Qari) => QARIS.some((x) => x.id === qari && x.at);
export const wholeSize = (qari: Qari) => (wholeSuras(qari) ? WHOLE[qari]! : null);

interface Suras {
	/** bytes in each piece but the last */
	piece: number;
	/** of each sura */
	bytes: number[];
	/** when each of its ayat begins, in hundredths of a second, as the times of the words are */
	starts: number[][];
	/**
	 * how long each sura takes over what takes the recordings of its ayat 1: they were taken from the tape apart. For each ayah, where
	 * the sura was put together from two tapes
	 */
	speeds: (number | number[])[];
	/** when the words are said of the ayat that are not recited here as in their own recordings, in place of the times of those */
	words?: Record<AyahKey, number[]>;
}
export interface Sura {
	blob: Blob;
	starts: number[];
	/** of an ayah */
	speed: (a: number) => number;
	words: Record<AyahKey, number[]>;
}
export const surasFile = (qari: string) => `data/${qari}/surahs.json`;
const suras = recent<Suras>(4, async (qari) => {
	const r = await fetch(asset(surasFile(qari)));
	if (!r.ok) throw Error(`surahs.json: ${r.status}`);
	return r.json();
});

export const numbers = (k: AyahKey) => k.split(':').map(Number) as [s: number, a: number];
/** The ayah being recited at a time: the last that has begun, or the first, before which the basmala is said. */
export function ayahAt(starts: number[], at: number): number {
	let a = 1;
	while (a < starts.length && starts[a] <= at) a++;
	return a;
}
/** Where to begin, in seconds, for an ayah to be heard whole: the first with all that is said before it. */
export const beginsAt = (starts: number[], a: number) => (a === 1 ? 0 : starts[a - 1] / 100);
/** Where the last ayah that is wanted is over: in the silence before the next, or at the end. */
export const endsAt = (starts: number[], a: number) => (a < starts.length ? starts[a] / 100 : Infinity);

/** The last of the ayat that are recited on in one sura from the nth: they follow one another. */
export function runEnd(ayat: readonly AyahKey[], n: number): number {
	const [s] = numbers(ayat[n]);
	while (n + 1 < ayat.length && numbers(ayat[n + 1])[0] === s) n++;
	return n;
}

export const pieces = (bytes: number, piece: number) => Math.ceil(bytes / piece);
export const pieceOf = (qari: Qari, s: number, n: number) =>
	`${AT}/${qari}/pieces/${String(s).padStart(3, '0')}-${n}.m4a`;

class Getting {
	/** percent of a sura that is waited for; null: none is */
	part = $state<number | null>(null);
}
export const getting = new Getting();

const AT_ONCE = 6;
const joined = recent<Blob>(1, async (key) => {
	const [qari, s] = key.split(' ') as [Qari, string];
	const { bytes, piece } = await suras(qari);
	const all = pieces(bytes[+s - 1], piece);
	const parts = new Array<ArrayBuffer>(all);
	let had = 0;
	let next = 0;
	const get = async () => {
		while (next < all) {
			const n = next++;
			// not blobs: Firefox cannot go to a place in a file made of those before it has read as far (measured 2026-12-30)
			parts[n] = await (await through(recited(qari), pieceOf(qari, +s, n))).arrayBuffer();
			getting.part = Math.floor((100 * ++had) / all);
		}
	};
	await Promise.all(Array.from({ length: AT_ONCE }, get));
	return new Blob(parts, { type: 'audio/mp4' });
});
/** A sura and when its ayat begin: kept on this device, or else fetched and kept. */
export async function sura(qari: Qari, s: number): Promise<Sura> {
	try {
		const [blob, { starts, speeds, words = {} }] = await Promise.all([joined(`${qari} ${s}`), suras(qari)]);
		const speed = speeds[s - 1];
		return {
			blob,
			starts: starts[s - 1],
			speed: (a) => (typeof speed === 'number' ? speed : speed[a - 1]),
			words,
		};
	} finally {
		getting.part = null;
	}
}
/** The files a sura comes in. */
export async function filesOf(qari: Qari, s: number): Promise<string[]> {
	const { bytes, piece } = await suras(qari);
	return Array.from({ length: pieces(bytes[s - 1], piece) }, (_, n) => pieceOf(qari, s, n));
}
/** Is all of a sura on this device? */
export async function isKept(qari: Qari, s: number): Promise<boolean> {
	if (!wholeSuras(qari)) return false;
	try {
		const cache = await caches.open(recited(qari));
		const had = await Promise.all((await filesOf(qari, s)).map((file) => cache.match(file)));
		return had.every(Boolean);
	} catch {
		return false;
	}
}
/** Has the pieces of a sura kept, for when it is its turn. */
export async function keepSura(qari: Qari, s: number): Promise<void> {
	try {
		for (const file of await filesOf(qari, s)) await through(recited(qari), file);
	} catch {} // it is asked for again when it is played
}
