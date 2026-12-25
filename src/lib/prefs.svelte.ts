import type { Facet, Lang, NotesStyle } from './types.ts';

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
	page: number;
	/** has held a word before: the hint is no longer needed */
	held: boolean;
}

const KEY = 'itqaan';
export const PAGES = 604;
export const STYLES: readonly NotesStyle[] = ['sheet', 'fold'];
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
		page: 1,
		held: false,
	};
	let o: Partial<Record<keyof Prefs, unknown>>;
	try {
		o = JSON.parse(text ?? '{}') ?? {};
	} catch {
		return p;
	}
	if (o.lang === 'en') p.lang = 'en';
	if (o.theme === 'light' || o.theme === 'dark') p.theme = o.theme;
	p.notes = STYLES.find((x) => x === o.notes) ?? p.notes;
	p.facet = FACETS.find((x) => x === o.facet) ?? p.facet;
	for (const k of ['tajwid', 'marks', 'listened', 'held'] as const) {
		const v = o[k];
		if (typeof v === 'boolean') p[k] = v;
	}
	// the earlier vowel check's switch: those who had it on have met Quran Lab, and need its sharing switch in the settings
	if ((o as { vowels?: unknown }).vowels === true) p.listened = true;
	if (Number.isInteger(o.page) && Number(o.page) >= 1 && Number(o.page) <= PAGES) p.page = Number(o.page);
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
