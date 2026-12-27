import { QARIS, type Qari } from './qaris.ts';
import type { Facet, Lang, LenUnit, Range, Unit } from './types.ts';

export type Cues = 'silent' | 'pings' | 'reciter';
export type VoiceAct = 'listen' | 'drill' | 'ask';
/** What Voice mode remembers between visits. */
export interface VoicePrefs extends Range {
	act: VoiceAct;
	count: number;
	len: number;
	lenUnit: LenUnit;
}
/** What itqaan remembers about how the reader likes it, and where they were. */
export interface Prefs {
	lang: Lang;
	/** '' follows the device */
	theme: '' | 'light' | 'dark';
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
	/** how fast it is played in Voice mode's Listen: 1 as it was recited */
	speed: Speed;
	page: number;
	/** was last at home, the search, and not in the mushaf */
	home: boolean;
	/** has held a word before: the hint is no longer needed */
	held: boolean;
	/** last Voice mode activity, range, and question settings; absent before the first visit */
	voice?: VoicePrefs;
}

const KEY = 'itqaan';
export const PAGES = 604;
/** how fast the qari may be played in Voice mode's Listen */
export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5] as const;
export type Speed = (typeof SPEEDS)[number];
const LANGS: readonly Lang[] = ['ar', 'en', 'id'];
const FACETS: readonly Facet[] = ['word', 'ayah', 'similar'];
const ACTS: readonly VoiceAct[] = ['listen', 'drill', 'ask'];
/** in the order they are offered */
export const UNITS: readonly Unit[] = ['juz', 'sura', 'hizb', 'page', 'all'];
/** how many there are of each */
export const MAX: Record<Unit, number> = { page: PAGES, hizb: 60, juz: 30, sura: 114, all: 1 };
/** how long an Ask me question can be */
export const LENS: Record<LenUnit, readonly number[]> = { ayah: [1, 2, 3, 5, 7, 10], page: [1, 2, 3, 5] };

function readVoice(raw: unknown): VoicePrefs | undefined {
	if (!raw || typeof raw !== 'object') return undefined;
	const o = raw as Partial<Record<keyof VoicePrefs, unknown>>;
	const act = ACTS.find((x) => x === o.act) ?? 'listen';
	const unit = UNITS.find((x) => x === o.unit) ?? 'juz';
	const max = MAX[unit];
	const int = (v: unknown, lo: number, hi: number, fallback: number) =>
		Number.isInteger(v) && Number(v) >= lo && Number(v) <= hi ? Number(v) : fallback;
	const from = int(o.from, 1, max, 1);
	const to = int(o.to, 1, max, from);
	const a0 = int(o.a0, 1, 286, 1);
	const a1 = int(o.a1, 1, 286, 1);
	const count = int(o.count, 1, 20, 5);
	const lenUnit = o.lenUnit === 'page' ? 'page' : 'ayah';
	const len = LENS[lenUnit].includes(Number(o.len)) ? Number(o.len) : lenUnit === 'page' ? 1 : 5;
	return { act, unit, from, to, a0, a1, count, len, lenUnit };
}

export function readPrefs(text: string | null): Prefs {
	const p: Prefs = {
		lang: 'ar',
		theme: '',
		facet: 'word',
		tajwid: false,
		marks: true,
		listened: false,
		cues: 'silent',
		qari: 'akhdar',
		speed: 1,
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
	if (o.cues === 'pings' || o.cues === 'reciter') p.cues = o.cues;
	p.qari = QARIS.find((x) => x.id === o.qari)?.id ?? p.qari;
	p.speed = SPEEDS.find((x) => x === o.speed) ?? p.speed;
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
	const voice = readVoice(o.voice);
	if (voice) p.voice = voice;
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
