import { QARIS, type Qari } from './qaris.ts';
import type { Facet, Lang, NotesStyle } from './types.ts';

export type Cues = 'silent' | 'pings' | 'reciter';
/** What itqaan remembers about how the reader likes it, and where they were. */
export interface Prefs {
	lang: Lang;
	/** '' follows the device */
	theme: '' | 'light' | 'dark';
	notes: NotesStyle;
	/** the facet last looked at: notes open on it */
	facet: Facet;
	tajwid: boolean;
	marks: boolean;
	/** has been listened to before: the model may be made ready early */
	listened: boolean;
	/** what is heard while being listened to: nothing, or a ping for a word left out or swapped, or that and a qari who says it */
	cues: Cues;
	/** whose recording is played */
	qari: Qari;
	page: number;
	/** was last at home, the search, and not in the mushaf */
	home: boolean;
	/** has held a word before: the hint is no longer needed */
	held: boolean;
}

const KEY = 'itqaan';
export const PAGES = 604;
export const STYLES: readonly NotesStyle[] = ['sheet', 'fold'];
const LANGS: readonly Lang[] = ['ar', 'en', 'id'];
const FACETS: readonly Facet[] = ['word', 'ayah', 'similar'];

export function readPrefs(text: string | null): Prefs {
	const p: Prefs = {
		lang: 'ar',
		theme: '',
		notes: 'sheet',
		facet: 'word',
		tajwid: false,
		marks: true,
		listened: false,
		cues: 'silent',
		qari: 'akhdar',
		page: 1,
		home: true,
		held: false,
	};
	let o: Partial<Record<keyof Prefs, unknown>>;
	try {
		o = JSON.parse(text ?? '{}') ?? {};
	} catch {
		return p;
	}
	p.lang = LANGS.find((x) => x === o.lang) ?? p.lang;
	if (o.theme === 'light' || o.theme === 'dark') p.theme = o.theme;
	p.notes = STYLES.find((x) => x === o.notes) ?? p.notes;
	if (o.cues === 'pings' || o.cues === 'reciter') p.cues = o.cues;
	p.qari = QARIS.find((x) => x.id === o.qari)?.id ?? p.qari;
	p.facet = FACETS.find((x) => x === o.facet) ?? p.facet;
	for (const k of ['tajwid', 'marks', 'listened', 'held'] as const) {
		const v = o[k];
		if (typeof v === 'boolean') p[k] = v;
	}
	// the earlier vowel check's switch: those who had it on have met Quran Lab, and need its sharing switch in the settings
	if ((o as { vowels?: unknown }).vowels === true) p.listened = true;
	if (Number.isInteger(o.page) && Number(o.page) >= 1 && Number(o.page) <= PAGES) p.page = Number(o.page);
	// before there was a home, whoever had a page was in the mushaf
	p.home = typeof o.home === 'boolean' ? o.home : o.page === undefined;
	return p;
}

export function stored(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null; // storage is blocked: itqaan works, and forgets
	}
}
export function store(key: string, value: unknown) {
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch {}
}

export const prefs = $state(readPrefs(stored(KEY)));
export const save = () => store(KEY, prefs);
