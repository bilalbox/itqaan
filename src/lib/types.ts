export type NotesStyle = 'sheet' | 'fold';
export type Facet = 'word' | 'ayah' | 'similar';
export type Lang = 'ar' | 'en' | 'id';
/** An ayah: "2:58". */
export type AyahKey = string;
/** A word: "2:58/5", counted from 0. */
export type WordId = string;

export interface Word {
	/** as the mushaf writes it, in the Hafs script */
	t: string;
	/** meaning, English gloss, iʿrab */
	m?: string | null;
	e?: string | null;
	i?: string | null;
	/** dictionary form, root in the corpus's letters, root in Arabic */
	l?: string | null;
	r?: string | null;
	ra?: string | null;
}

/** One of the places compared: the wording that parts, with a few words either side. */
export interface Place {
	s: number;
	a: number;
	p: number;
	/** where the wording starts in its ayah */
	at: number;
	pre: string[];
	/** [word, 1 when the other places do not have it] */
	mid: [string, number][];
	post: string[];
}

export interface LookAlike {
	/** the words of this ayah it covers: n of them from i (n is 0 when this ayah leaves something out) */
	i: number;
	n: number;
	score: number;
	here: Place;
	there: Place[];
	/** [rule, why they differ] */
	notes: [string, string][];
}

export interface Ayah {
	ma: string;
	en: string;
	/** iʿrab of the whole ayah: [words, iʿrab, index of the word or -1] */
	ir: [string, string, number][];
	w: Word[];
	mt: LookAlike[];
}

/** [glyphs, ayah, index of the word, or -1 for the ayah's number] */
export type Glyph = [string, AyahKey, number];

export interface PageData {
	p: number;
	/** lines that hold no ayah: a sura's title or its basmala */
	heads: Record<string, ['sura' | 'basmala', number] | undefined>;
	lines: Record<string, Glyph[] | undefined>;
	/** widths in em, in the plain and in the tajwid fonts */
	lw: Record<string, number>;
	tw: Record<string, number>;
	v: Record<AyahKey, Ayah>;
	raghib: Record<string, string[] | undefined>;
}

export interface MushafIndex {
	/** [Arabic, English, how many ayat] */
	surahs: [string, string, number][];
	/** s and a: the first ayah of the page */
	pages: { p: number; juz: number; s: number; a: number; w: number }[];
	/** the ayah each juzʾ begins with */
	juz: [number, number][];
}

/** What a stretch of the mushaf can be named by. */
export type Unit = 'page' | 'hizb' | 'juz' | 'sura' | 'all';
export interface Range {
	unit: Unit;
	from: number;
	to: number;
	/** ayah bounds, used when unit is 'sura' */
	a0: number;
	a1: number;
}
/** How the length of an Ask me question is counted. */
export type LenUnit = 'ayah' | 'page';
