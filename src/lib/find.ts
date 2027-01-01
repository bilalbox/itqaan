// Finding a place in the mushaf: by sura, ayah, page, juzʾ or ḥizb, or by words of an ayah typed in today's spelling.
import { HIZB } from './parts.ts';
import type { MushafIndex } from './types.ts';

export type Found =
	| { kind: 'page'; p: number }
	| { kind: 'juz'; n: number; p: number; k: string }
	| { kind: 'hizb'; n: number; p: number; k: string }
	| { kind: 'sura'; s: number; p: number }
	| { kind: 'ayah'; k: string; p: number }
	/** words of an ayah: n of them from i */
	| { kind: 'words'; k: string; p: number; i: number; n: number };

const latinDigits = (s: string) => s.replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) % 16));

/** the page an ayah is on: none runs over onto the next */
export function pageOf(index: MushafIndex, s: number, a: number): number {
	let lo = 0;
	let hi = index.pages.length - 1;
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		const at = index.pages[mid];
		if (at.s < s || (at.s === s && at.a <= a)) lo = mid;
		else hi = mid - 1;
	}
	return index.pages[lo].p;
}

// ---------------------------------------------------------------- names and numbers
const MARKS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g;
const arabicName = (s: string) =>
	s
		.replace(MARKS, '')
		.replace(/[أإآٱ]/g, 'ا')
		.replace(/ى/g, 'ي')
		.replace(/ة/g, 'ه')
		.replace(/ؤ/g, 'و')
		.replace(/[ئء]/g, '')
		.replace(/[^\u0621-\u064a]/g, '');
/** "Āl ʿim'rān", "Al Imran" and "aal-imraan" are one name */
const latinName = (s: string) =>
	s
		.normalize('NFD')
		.toLowerCase()
		.replace(/[^a-z]/g, '')
		.replace(/sy/g, 'sh') // Indonesian: asy-Syams, al-Kautsar, adz-Dzariyat
		.replace(/ts/g, 'th')
		.replace(/dz/g, 'dh')
		.replace(/ee/g, 'i')
		.replace(/oo|ou/g, 'u')
		.replace(/au/g, 'aw')
		.replace(/ai/g, 'ay')
		.replace(/(.)\1+/g, '$1');
/** how well a typed name fits: 0 the whole of it, 1 its beginning, 2 somewhere in it; or null */
function closeness(name: string, typed: string, article: RegExp): number | null {
	if (!typed) return null;
	const short = name.replace(article, '');
	if (name === typed || short === typed) return 0;
	if (name.startsWith(typed) || short.startsWith(typed)) return 1;
	return typed.length > 2 && name.includes(typed) ? 2 : null;
}
/** "an-Nisa", "annisa", "ash shams": the article is written al- in our names, and left out of what was typed */
const noArticle = (s: string) =>
	s
		.trim()
		.toLowerCase()
		.replace(/^a(l|n|r|s|sh|sy|t|ts|d|dh|dz|th|z)[\s'’-]+(?=\S)/, '')
		.replace(/^a(sh|sy|ts|dh|dz|[nrstdz])(?=\1)/, '');
function suras(index: MushafIndex, typed: string): number[] {
	const ar = arabicName(typed.replace(/^\s*سور[ةه]\s+/, ''));
	const plain = typed.replace(/^\s*(surah?|surat)\s+/i, '');
	const en = latinName(plain);
	const bare = latinName(noArticle(plain));
	return index.surahs
		.map(([arabic, english], i) => ({
			s: i + 1,
			by:
				closeness(arabicName(arabic), ar, /^ال/) ??
				closeness(latinName(english), en, /^al/) ??
				closeness(latinName(english), bare, /^al/),
		}))
		.filter((x): x is { s: number; by: number } => x.by !== null)
		.sort((a, b) => a.by - b.by || a.s - b.s)
		.map((x) => x.s);
}

/** What a name or a number may stand for, the likeliest first. */
export function places(index: MushafIndex, typed: string): Found[] {
	const q = latinDigits(typed).trim();
	const page = (n: number): Found[] => (index.pages[n - 1] ? [{ kind: 'page', p: n }] : []);
	const juz = (n: number): Found[] => {
		const at = index.juz[n - 1];
		return at ? [{ kind: 'juz', n, p: pageOf(index, ...at), k: at.join(':') }] : [];
	};
	const hizb = (n: number): Found[] => {
		const k = HIZB[n - 1];
		if (!k) return [];
		const [s, a] = k.split(':').map(Number);
		return [{ kind: 'hizb', n, p: pageOf(index, s, a), k }];
	};
	const sura = (s: number): Found[] =>
		index.surahs[s - 1] ? [{ kind: 'sura', s, p: pageOf(index, s, 1) }] : [];
	const ayah = (s: number, a: number): Found[] =>
		a >= 1 && a <= (index.surahs[s - 1]?.[2] ?? 0)
			? [{ kind: 'ayah', k: `${s}:${a}`, p: pageOf(index, s, a) }]
			: [];

	const number = /^(\d+)$/.exec(q);
	if (number) {
		const n = Number(number[1]);
		return [...page(n), ...sura(n), ...juz(n), ...hizb(n)];
	}
	const pair = /^(\d+)\s*[:：/.,،\s-]\s*(\d*)$/.exec(q);
	if (pair) return pair[2] ? ayah(Number(pair[1]), Number(pair[2])) : sura(Number(pair[1]));
	const named = /^(.*?[^\d\s:،,-])[\s:،,-]*(\d+)$/.exec(q);
	if (named) {
		const [, name, digits] = named;
		const n = Number(digits);
		if (/^(صفح[ةه]|page|pg?\.?|halaman|hal\.?|hlm\.?)$/i.test(name)) return page(n);
		if (/^(ال)?(جزء|جز)$|^ju[zs]['ʾʼ’]?$/i.test(name.replace(MARKS, ''))) return juz(n);
		if (/^(ال)?حزب$|^h[iı]zi?b$/i.test(name.replace(MARKS, '').normalize('NFD').replace(/\p{M}/gu, '')))
			return hizb(n);
		return suras(index, name).flatMap((s) => ayah(s, n));
	}
	return suras(index, q).flatMap(sura);
}

// ---------------------------------------------------------------- words
/** One word of the mushaf in plain letters. The small alif stays: today's spelling writes some of them and not others. */
export const letters = (w: string) =>
	w
		.replace(/وٰ/g, 'ا') // الصلوٰة
		.replace(/ىٰ(?=[\u064b-\u065f\u06d6-\u06ed]*[\u0621-\u064a])/g, 'ا') // التورىٰة
		.replace(/[\u0654\u0655]/g, 'ء')
		.replace(/\u06e7/g, 'ي')
		.replace(/\u06e8/g, 'ن')
		.replace(/[أإآٱ]/g, 'ا')
		.replace(/[^\u0621-\u063a\u0641-\u064a\u0670]/g, '')
		.replace(/ى/g, 'ي');

export interface Text {
	/** every ayah on a line of its own, in plain letters */
	all: string;
	/** where each line starts */
	at: number[];
	keys: string[];
	/** the words of an ayah as the mushaf writes them */
	words: Map<string, string[]>;
}
/** suras: the ayat of each, their words parted by spaces */
export function buildText(suras: string[][]): Text {
	const text: Text = { all: '', at: [], keys: [], words: new Map() };
	const lines: string[] = [];
	let at = 0;
	suras.forEach((ayat, s) => {
		ayat.forEach((ayah, a) => {
			const words = ayah.split(' ');
			const line = ` ${words.map(letters).join(' ')}\n`;
			const k = `${s + 1}:${a + 1}`;
			text.at.push(at);
			text.keys.push(k);
			text.words.set(k, words);
			lines.push(line);
			at += line.length;
		});
	});
	text.all = lines.join('');
	return text;
}

const ALIKE: Record<string, string> = {
	ا: 'ء?[اٰ]', // ءامنوا
	و: '[وؤ]',
	ؤ: '[ؤءو]',
	ي: '[يئ]',
	ى: '(?:ي|ء?[اٰ])', // رءا
	ئ: '[ئءي]',
	ء: '[ءئؤ]',
	ة: '[ةهت]',
	ه: '[هة]',
};
/** The typed words as a pattern: at first letter by letter, then without the alifs and hamzas, where the two spellings part. */
function pattern(typed: string, loose: boolean): RegExp | null {
	const q = typed
		.replace(MARKS, '')
		.replace(/[أإآٱ]/g, 'ا')
		.replace(/[^\u0621-\u063a\u0641-\u064a\s]/g, '')
		.trim();
	const cs = [...q.replace(/\s+/g, '')].filter((c) => !loose || !'اءئؤ'.includes(c));
	if (cs.length < (loose ? 3 : 2)) return null;
	const between = loose ? '[اٰءئؤ ]*' : 'ٰ? ?ٰ?';
	const body = cs.map((c, i) => {
		const one = ALIKE[c] ?? c;
		// الليل is written with one lam in the mushaf, داوود with one waw, يحيي with one ya
		const maybe = c === cs[i - 1] && (c === 'ل' || (loose && 'وي'.includes(c)));
		return maybe ? `(?:${between}${one})?` : (i ? between : '') + one;
	});
	// from the start of a word, or after the يا, و or ف written on to it
	return new RegExp(`(?<= | يٰ| [وف])${loose ? '[اٰءئؤ]*' : ''}${body.join('')}ٰ?`, 'g');
}

/** The ayat that have these words in this order, each once: first those where they are whole words. */
export function search(index: MushafIndex, text: Text, typed: string): Found[] {
	for (const loose of [false, true]) {
		const re = pattern(typed, loose);
		const whole: Found[] = [];
		const begun: Found[] = [];
		let line = -1;
		for (const m of re ? text.all.matchAll(re) : []) {
			let lo = Math.max(line, 0);
			let hi = text.at.length - 1;
			while (lo < hi) {
				const mid = (lo + hi + 1) >> 1;
				if (text.at[mid] <= m.index) lo = mid;
				else hi = mid - 1;
			}
			if (lo === line) continue;
			line = lo;
			const k = text.keys[lo];
			const [s, a] = k.split(':').map(Number);
			const spaces = (x: string) => x.split(' ').length - 1;
			const i = spaces(text.all.slice(text.at[lo], m.index)) - 1;
			const ends = ' \n'.includes(text.all[m.index + m[0].length]) && !'وف'.includes(text.all[m.index - 1]);
			(ends ? whole : begun).push({
				kind: 'words',
				k,
				p: pageOf(index, s, a),
				i,
				n: spaces(m[0].trimEnd()) + 1,
			});
		}
		if (whole.length || begun.length) return [...whole, ...begun];
	}
	return [];
}
