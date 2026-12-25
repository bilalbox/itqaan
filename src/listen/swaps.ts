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

/** at: where the ayah's words start in the script */
export function rivals(v: { mt: LookAlike[] }, at: number): Rival[] {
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
	return out;
}
