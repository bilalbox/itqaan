// A sound that was not as the ayah has it, shown in its whole word as the mushaf writes it: "إِن" where the page has "أَن", with the
// letter it is about set apart. The page writes more letters than are said, and some sounds without a letter, so the two are first
// laid side by side. Where they cannot be, there is no answer: a guess here would misquote the ayah.

/** a word in three parts: before the letter it is about, that letter with its signs, and after */
export type Marked = [before: string, letter: string, after: string];

/** the model's units 2 to 29, in order */
const LETTERS = 'ءبتثجحخدذرزسشصضطظعغفقكلمنهوي';
const HAMZA = 2;
const TA = 4;
const MIM = 25;
const NUN = 26;
const HA = 27;
const IKHFA = 30;
const isVowel = (u: number | undefined) => u !== undefined && u >= 31 && u <= 36;
const short = (u: number) => (u > 33 ? u - 3 : u);

// signs, each as fatha, kasra, damma: units 31, 32, 33
const SHORT = '\u064e\u0650\u064f';
/** with an n: said clearly, running on into the next word, and as an m before a b */
const TANWIN = [
	['\u064b', '\u064d', '\u064c'],
	['\u0657', '\u0656', '\u065e'],
	['\u064e\u06e2', '\u0650\u06ed', '\u064f\u06e2'],
];
const MADDA = '\u0653';
const SUKUN = '\u06e1';
const DAGGER = '\u0670';
const HAMZA_MARK = /[\u0654\u0655]/;
/** what tells of a vowel, or of there being none */
const VOWEL_SIGNS = /[\u064b-\u0650\u0652\u0653\u0656\u0657\u065e\u0670\u06e1\u06e2\u06ed]/g;
const LONG = ['ا', 'ي', 'و'];
const CARRIES = /^[اىيو\u06e5\u06e6]/;
const WAQF = /[\u06d6-\u06db\u06dd\u06de\u06e9 ]/g;

interface Cluster {
	/** the letter, then its signs */
	text: string;
	base: string;
	/** the vowel written on it, 31 to 33 */
	vowel?: number;
	tanwin?: string[];
}
function clusters(word: string): Cluster[] {
	return (word.match(/[\p{Lo}\u0640\u06e5\u06e6][^\p{Lo}\u0640\u06e5\u06e6]*/gu) ?? []).map((text) => {
		const tanwin = TANWIN.find((x) => x.some((c) => text.includes(c)));
		const at = (tanwin ?? [...SHORT]).findIndex((c) => text.includes(c));
		const vowel = at >= 0 ? 31 + at : text[0] === 'أ' && text.includes(MADDA) ? 31 : undefined; // that is "ءَا" in one
		return { text, base: text[0], tanwin, vowel };
	});
}
/** the units a letter may be said as */
function sayings({ text, base }: Cluster): number[] {
	if (HAMZA_MARK.test(text) || 'أإؤئء'.includes(base)) return [HAMZA];
	if (base === 'ة') return [TA, HA];
	if (base === 'ن') return [NUN, IKHFA, MIM];
	if (base === 'ى') return [29];
	const n = LETTERS.indexOf(base);
	return n < 0 ? [] : [n + 2];
}

/** For each cluster, the place of the unit it is said as; -1 for one that is not said. Null if the word cannot be read so. */
function align(cs: Cluster[], units: number[]): number[] | null {
	const dead = new Set<number>();
	const out: number[] = [];
	const read = (c: number, u: number): boolean => {
		if (c === cs.length) return u === units.length;
		const key = c * 1000 + u;
		if (dead.has(key)) return false;
		const x = cs[c];
		const go = (at: number, next: number) => {
			out[c] = at;
			return read(c + 1, next);
		};
		if (sayings(x).includes(units[u])) {
			const v = units[u + 1];
			if (x.vowel === undefined) {
				if (go(u, u + 1)) return true;
			} else if (isVowel(v) && short(v) === x.vowel) {
				if (go(u, u + 2)) return true;
				// the n of a tanwin, as it sounds before the next word, and the kasra that may join it to that
				if (x.tanwin && u + 2 < units.length && !isVowel(units[u + 2]))
					if (go(u, u + 3) || (units[u + 3] === 32 && go(u, u + 4))) return true;
			} else if (!isVowel(v) && go(u, u + 1)) return true; // stopped on
		}
		// begun with: the alif that is otherwise not said
		if (!c && x.base === 'ٱ' && units[0] === HAMZA && isVowel(units[1]) && go(0, 2)) return true;
		if (x.vowel === undefined && !HAMZA_MARK.test(x.text) && go(-1, u)) return true;
		// "هُوَ" stopped on is said "هُو"
		if (
			c === cs.length - 1 &&
			'وي'.includes(x.base) &&
			units[u - 1] === (x.base === 'و' ? 36 : 35) &&
			go(-1, u)
		)
			return true;
		dead.add(key);
		return false;
	};
	return read(0, 0) ? out : null;
}

/**
 * word: as the page has it. units: how it should sound; at: the place in them of the letter that sounded otherwise. heard: that
 * letter and its vowel as they sounded, or nothing if it was not heard. Null when the letter cannot be placed or written.
 */
export function written(
	word: string,
	units: number[],
	at: number,
	heard: number[],
): { was: Marked; heard: Marked | null } | null {
	const cs = clusters(word.replace(WAQF, ''));
	const places = align(cs, units);
	const c = places?.indexOf(at) ?? -1;
	if (!places || c < 0) return null;
	const x = cs[c];
	const join = (from: number, to?: number) =>
		cs
			.slice(from, to)
			.map((o) => o.text)
			.join('');
	// a long vowel is written with the letter after it
	let end = c + 1;
	const carried = (n: number) => places[n] === -1 && cs[n].vowel === undefined && CARRIES.test(cs[n].text);
	if (
		units[at + 1] > 33 &&
		!x.text.includes(DAGGER) &&
		!(x.base === 'أ' && x.text.includes(MADDA)) &&
		end < cs.length &&
		carried(end)
	)
		end++;
	const was: Marked = [join(0, c), join(c, end), join(end)];
	if (!heard.length) return { was, heard: null };

	const [letter, v, ...more] = heard;
	if (letter !== units[at] || more.length || x.base === 'ٱ' || (v !== undefined && !isVowel(v))) return null;
	let base = x.base;
	const signs = x.text.slice(1).replace(VOWEL_SIGNS, '');
	if (base === 'أ' || base === 'إ') {
		if (v === 34) base = 'ء';
		else if (v !== undefined && short(v) === 32) base = c < 2 || cs[c - 1].base === 'ل' ? 'إ' : base;
		else base = 'أ';
	}
	if (v === undefined) return { was, heard: [was[0], base + signs + SUKUN, was[2]] };
	if (x.tanwin) {
		if (v > 33) return null;
		// only a fatha has an alif after it
		const seat = x.vowel === 31 && end < cs.length && places[end] === -1 ? 1 : 0;
		const alif = v === 31 && x.vowel !== 31 && !'ةء'.includes(base) ? 'ا' : '';
		return {
			was,
			heard: [was[0], base + signs + x.tanwin[v - 31] + alif, join(end + (v === 31 ? 0 : seat))],
		};
	}
	const said = base + signs + SHORT[short(v) - 31];
	if (v < 34) return { was, heard: [was[0], said, was[2]] };
	// "أَيۡ" heard as "إِي": the letter that would carry the long vowel is there already
	const next = cs[end];
	const same =
		next && next.base === LONG[v - 34] && next.vowel === undefined && !next.text.includes('\u0651');
	if (same) return { was, heard: [was[0], said + next.base, join(end + 1)] };
	return { was, heard: [was[0], said + LONG[v - 34], was[2]] };
}
