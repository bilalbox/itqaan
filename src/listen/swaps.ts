// The look-alike wordings worth listening for: those that differ from this ayah's in sound, not only in spelling.
import type { AyahKey, LookAlike } from '../lib/types.ts';

/** A word expected, as the page has it. */
export interface Expected {
	/** as the mushaf writes it */
	t: string;
	/** it opens an ayah */
	a: boolean;
	/** its ayah */
	k: AyahKey;
}
/** At word i, in place of n words: other wordings, and where in which ayah each stands. */
export interface Rival {
	i: number;
	n: number;
	alts: { text: string; k: AyahKey; p: number; at: number; n: number }[];
}

// the mushaf spells some sounds two ways (small alif or full, small ya or full, open or closed ta): those are not different words
const LET = 'ءابتثجحخدذرزسشصضطظعغفقكلمنهوي';
const FOLD: Record<string, string> = { أ: 'ا', إ: 'ا', آ: 'ا', ٱ: 'ا', ى: 'ي', ئ: 'ي', ؤ: 'و', ة: 'ه' };
const sound = (w: string) =>
	[
		...w
			.replace(/[وى]\u0670/g, 'ا')
			.replace(/\u0670/g, 'ا')
			.replace(/[\u06e6\u06e7]/g, 'ي')
			.replace(/\u06e5/g, 'و')
			.replace(/ة/g, 'ت')
			.replace(/وا\u06df?\u0652?$/, 'و')
			.replace(/ى/g, 'ا'),
	]
		.map((c) => FOLD[c] ?? c)
		.filter((c) => LET.includes(c))
		.join('')
		.replace(/ا+/g, 'ا')
		.replace(/ي+/g, 'ي');
const say = (ws: string[]) => ws.map(sound).join(' ');

/** v: an ayah on page p; at: where its words start in the script */
export function rivals(
	v: { mt: LookAlike[]; w: { t: string }[] },
	at: number,
	k: AyahKey,
	p: number,
): Rival[] {
	const out: Rival[] = [];
	for (const m of v.mt) {
		if (!m.n || m.n > 4) continue;
		const seen = new Set([say(m.here.mid.map((x) => x[0])), '']);
		const alts: Rival['alts'] = [];
		for (const r of m.there) {
			const words = r.mid.map((x) => x[0]);
			const s = say(words);
			if (seen.has(s)) continue;
			seen.add(s);
			alts.push({ text: words.join(' '), k: `${r.s}:${r.a}`, p: r.p, at: r.at, n: words.length });
		}
		if (alts.length) out.push({ i: at + m.i, n: m.n, alts });
	}
	return [
		...out,
		...twins(
			v.w.map((x) => x.t),
			at,
			k,
			p,
			out,
		),
	];
}

/** Places in an ayah that two words lead up to which it also has elsewhere, going on otherwise: the reader may take the other way. */
function twins(ws: string[], at: number, k: AyahKey, p: number, known: Rival[]): Rival[] {
	const heard = ws.map(sound);
	const out: Rival[] = [];
	for (let i = 2; i < ws.length; i++) {
		const seen = new Set([heard[i], '']);
		for (const r of known) if (r.i === at + i) for (const x of r.alts) seen.add(say(x.text.split(' ')));
		const alts: Rival['alts'] = [];
		for (let j = 2; j < ws.length; j++) {
			if (heard[j - 1] !== heard[i - 1] || heard[j - 2] !== heard[i - 2] || seen.has(heard[j])) continue;
			seen.add(heard[j]);
			alts.push({ text: ws[j], k, p, at: j, n: 1 });
		}
		if (alts.length) out.push({ i: at + i, n: 1, alts });
	}
	return out;
}
