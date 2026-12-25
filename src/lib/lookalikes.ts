import type { Ayah, LookAlike, Place } from './types.ts';

/** The words of an ayah that sit on a difference. Something left out belongs to the words either side of it. */
export const spanOf = (m: LookAlike) =>
	m.n ? Array.from({ length: m.n }, (_, i) => m.i + i) : [m.i - 1, m.i].filter((x) => x >= 0);
export const covered = (v: Ayah) => new Set(v.mt.flatMap(spanOf));

const WAQF = /[\u06d6-\u06dc]/g;
export const noWaqf = (s: string) => s.replace(WAQF, '');
/** the wording itself, as an answer to choose */
export const plain = (r: Place) => r.mid.map((x) => noWaqf(x[0])).join(' ');

const MARKS = /[\u064b-\u065f\u0670\u06d6-\u06ed]/g;
const length = (r: Place) => r.mid.map((x) => x[0].replace(MARKS, '')).join(' ').length;
/** too long to line up in one row */
export const isLong = (m: LookAlike) => [m.here, ...m.there].some((r) => length(r) > 17);

export interface Question {
	m: LookAlike;
	span: number[];
	opts: Place[];
}
/** The words of an ayah worth asking about, best known look-alikes first, none overlapping. */
export function questions(v: Ayah): Question[] {
	const used = new Set<number>();
	const out: Question[] = [];
	for (const m of [...v.mt].sort((a, b) => b.score - a.score)) {
		if (!m.n || m.n > 4) continue;
		const span = spanOf(m);
		if (span.some((i) => used.has(i))) continue;
		const all = [m.here, ...m.there].filter((r) => r.mid.length);
		const opts = all.filter((r, i) => all.findIndex((q) => plain(q) === plain(r)) === i);
		if (opts.length < 2) continue;
		for (const i of span) used.add(i);
		out.push({ m, span, opts });
	}
	return out;
}
