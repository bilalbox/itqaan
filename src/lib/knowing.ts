// What the reader says they have memorised, while the plan is being set up: chosen by juzʾ or by surah, kept by page. A page counts
// once every surah on it is chosen, or it would be asked for and could never be recited to its end.
import { mushafIndex } from './data.ts';
import type { Firmness } from './passes.ts';
import { PAGES } from './prefs.svelte.ts';
import type { MushafIndex } from './types.ts';

export type KnownBy = 'juz' | 'sura';
export interface Known {
	pages: ReadonlyMap<number, Firmness>;
	/** surahs chosen here: one of them alone may not fill a page */
	suras: ReadonlySet<number>;
	/** the pages as they were before anything was changed */
	was: ReadonlyMap<number, Firmness>;
}
/** none, or some of its pages; or all, and then how firm: mixed if not all alike. */
export type Extent = 'none' | 'some' | 'mixed' | Firmness;

export const knownFrom = (pages: ReadonlyMap<number, Firmness>): Known => ({
	pages,
	suras: new Set(),
	was: pages,
});

/** the surahs a page has ayat of */
function surasOn(p: number, idx: MushafIndex): number[] {
	const from = idx.pages[p - 1].s;
	const next = idx.pages[p];
	const to = next ? (next.a === 1 ? next.s - 1 : next.s) : idx.surahs.length;
	return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}
const allPages = Array.from({ length: PAGES }, (_, i) => i + 1);
const holds = (by: KnownBy, n: number, idx: MushafIndex) =>
	allPages.filter((p) => (by === 'juz' ? idx.pages[p - 1].juz === n : surasOn(p, idx).includes(n)));

const chosen = (x: Known, s: number, idx: MushafIndex) =>
	x.suras.has(s) || holds('sura', s, idx).some((p) => x.pages.has(p));
/** The pages this would add: of a surah, not those it shares with one that is not chosen. */
const fillable = (x: Known, by: KnownBy, n: number, idx: MushafIndex) =>
	holds(by, n, idx).filter(
		(p) => by === 'juz' || x.pages.has(p) || surasOn(p, idx).every((s) => s === n || chosen(x, s, idx)),
	);

export function extentOf(x: Known, by: KnownBy, n: number, idx: MushafIndex = mushafIndex()): Extent {
	const ps = fillable(x, by, n, idx);
	const had = ps.flatMap((p) => x.pages.get(p) ?? []);
	if (!had.length) return by === 'sura' && x.suras.has(n) ? 'some' : 'none';
	if (had.length < ps.length) return 'some';
	return had.every((f) => f === had[0]) ? had[0] : 'mixed';
}

/** One tap: all of it is known, as firm as it was; then shaky; then weak; then not known. */
export function tapped(x: Known, by: KnownBy, n: number, idx: MushafIndex = mushafIndex()): Known {
	const pages = new Map(x.pages);
	const suras = new Set(x.suras);
	const now = extentOf(x, by, n, idx);
	const alone = now === 'some' && !holds(by, n, idx).some((p) => pages.has(p)); // chosen, and it fills no page
	if (now === 'weak' || alone) {
		for (const p of holds(by, n, idx)) pages.delete(p);
		suras.delete(n);
	} else if (now === 'none' || now === 'some') {
		if (by === 'sura') suras.add(n);
		for (const p of fillable({ ...x, suras }, by, n, idx))
			if (!pages.has(p)) pages.set(p, x.was.get(p) ?? 'firm');
	} else for (const p of fillable(x, by, n, idx)) pages.set(p, now === 'shaky' ? 'weak' : 'shaky');
	return { ...x, pages, suras };
}
/** Everything, as firm as it was. */
export const everything = (x: Known): Known => ({
	...x,
	pages: new Map(allPages.map((p) => [p, x.pages.get(p) ?? x.was.get(p) ?? 'firm'])),
});
