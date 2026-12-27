import { buildText, pageOf, type Text } from './find.ts';
import type { AyahKey, MushafIndex, PageData } from './types.ts';

const BASE = import.meta.env.BASE_URL;
export const asset = (path: string) => `${BASE}${path}`;

/** what was asked for before the offline copy was being kept */
export const asked = new Set<string>();

async function get(path: string): Promise<Response> {
	asked.add(asset(path));
	const r = await fetch(asset(path));
	if (!r.ok) throw Error(`${path}: ${r.status}`);
	return r;
}

/** Remembers what `make` gave for the last `size` keys. A failure is not remembered, so it can be tried again. */
export function recent<T>(
	size: number,
	make: (key: string) => Promise<T>,
	gone?: (key: string, value: T) => void,
) {
	const kept = new Map<string, Promise<T>>();
	return (key: string): Promise<T> => {
		const had = kept.get(key);
		if (had) {
			kept.delete(key);
			kept.set(key, had);
			return had;
		}
		const made = make(key);
		kept.set(key, made);
		made.catch(() => kept.delete(key));
		for (const [k, v] of kept) {
			if (kept.size <= size) break;
			kept.delete(k);
			v.then((x) => gone?.(k, x)).catch(() => {});
		}
		return made;
	};
}

let index: MushafIndex | undefined;
export async function loadIndex() {
	index = await (await get('data/index.json')).json();
}
export const mushafIndex = () => index!;

/** the ayah after this one, or null after the last */
export function following(k: AyahKey, { surahs } = index!): AyahKey | null {
	const [s, a] = k.split(':').map(Number);
	if (a < surahs[s - 1][2]) return `${s}:${a + 1}`;
	return s < surahs.length ? `${s + 1}:1` : null;
}
export function pageOfAyah(k: AyahKey, idx = index!): number {
	const [s, a] = k.split(':').map(Number);
	return pageOf(idx, s, a);
}
/** the ayat of a page: none runs over onto the next */
export function ayatOf(p: number, idx = index!): AyahKey[] {
	const { pages } = idx;
	const next = pages[p] && `${pages[p].s}:${pages[p].a}`;
	const all: AyahKey[] = [];
	for (let k: AyahKey | null = `${pages[p - 1].s}:${pages[p - 1].a}`; k && k !== next; k = following(k, idx))
		all.push(k);
	return all;
}

const sizes = new Map<string, number>();
/** how many words an ayah has, once its page has been asked for */
export const ayahSize = (k: string) => sizes.get(k) ?? 0;
const pages = recent<PageData>(40, async (p) => {
	const d: PageData = await (await get(`data/p${p}.json`)).json();
	for (const [k, v] of Object.entries(d.v)) sizes.set(k, v.w.length);
	return d;
});
export const pageData = (p: number) => pages(String(p));
const indonesian = recent<Record<AyahKey, string>>(40, async (p) => (await get(indonesianFile(p))).json());
export const indonesianFile = (p: number | string) => `data/id/p${p}.json`;
/** The Mukhtasar in Indonesian, for the ayat of a page: fetched only for those who read it. */
export const indonesianTafsir = (p: number) => indonesian(String(p));
/** When each word of an ayah begins and ends, one after the other, in hundredths of a second. */
export type Times = Record<AyahKey, number[]>;
export const timesFile = (qari: string, p: number | string) => `data/${qari}/p${p}.json`;
const times = recent<Times>(12, async (file) => (await get(file)).json());
export const timesOf = (qari: string, p: number) => times(timesFile(qari, p));
const text = recent<Text>(1, async (file) => buildText(await (await get(file)).json()));
/** the whole mushaf, to search in */
export const mushafText = () => text('data/text.json');

// ---------------------------------------------------------------- fonts
import { palette } from './tajwid.ts';

const load = async (name: string, file: string, weight?: string) => {
	const f = new FontFace(
		name,
		await (await get(`fonts/${file}.woff2`)).arrayBuffer(),
		weight ? { weight } : {},
	);
	await f.load();
	document.fonts.add(f);
	return f;
};
const texts = recent(9, (name) =>
	load(name, name.toLowerCase(), { Naskh: '400 700', Literata: '400 600' }[name]),
);
export const textFont = (name: 'Hafs' | 'Naskh' | 'Literata') => texts(name);

/** How a page is written: plain, with tajwid colours, or with tajwid colours at night. */
export type Ink = 'P' | 'T' | 'N';
const shaded = new Set<number>();
let shades: CSSStyleSheet | undefined;
function shade(p: number) {
	if (shaded.has(p)) return;
	shaded.add(p);
	shades ??= document.head.appendChild(document.createElement('style')).sheet!;
	for (const ink of ['T', 'N'])
		shades.insertRule(
			`@font-palette-values --${ink}{font-family:T${p};override-colors:${palette(ink === 'N').map((c, i) => `${i} ${c}`)}}`,
		);
}
const opening = recent(3, (name) => load(name, name.toLowerCase())); // the first page's fonts write every basmala
const glyphs = recent(
	24,
	(name) => load(name, name.toLowerCase()),
	(_, f) => document.fonts.delete(f),
);
export function pageFont(ink: Ink, p: number) {
	if (ink !== 'P') shade(p);
	return (p === 1 ? opening : glyphs)(`${ink === 'P' ? 'P' : 'T'}${p}`);
}
export const face = (ink: Ink, p: number) =>
	ink === 'P' ? `font-family:P${p}` : `font-family:T${p};font-palette:--${ink}`;
