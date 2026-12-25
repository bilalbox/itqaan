// SPDX-License-Identifier: LicenseRef-NPL-1.3 (LICENSES/NPL-1.3.txt): it follows Quran Lab's documentation.
// The documented feedback engine for Quran Lab's model: https://sdk.quranlab.ai/docs/engine, steps 1 to 9 (letters, vowels
// and vowel lengths). Read that page before changing anything here; tests/unit/feedback.test.ts must keep passing.
// It compares how likely the whole take is under what the ayah has with how likely it is under each small change to it. Every
// threshold comes from the loaded model's own calibration, never from this file.
// unit 0 is the blank
const BAR = 1,
	V = 38,
	INF = -Infinity;
const isLetter = (u: number) => u >= 2 && u <= 29,
	isVowel = (u: number) => u >= 31 && u <= 36,
	isConsonant = (u: number) => u >= 2 && u <= 30; // 30: the ikhfa nasal
/** how far below the take's own likelihood a path may fall before it is left out, in nats */
const WIDE = 120;
const add = (a: number, b: number) =>
	a === INF ? b : b === INF ? a : a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b));

/** One of the model's outputs over a whole take: a row of `classes` numbers for each frame. */
export interface Head {
	values: Float32Array;
	frames: number;
	classes: number;
}
export type Heads = Record<'log_probs' | 'inter1_log_probs', Head>;
/** The parts of the loaded model's calibration that are read here. */
export interface Calibration {
	classes: string[];
	contexts: Record<
		string,
		{
			fusion: { clip: [number, number]; a: Record<string, number> };
			sites: Record<string, { status: string; thresholds: Record<string, number> }>;
		}
	>;
}
export interface Score {
	value: number;
	alternative: number[];
	a: number;
	b: number;
}
export interface Site {
	i: number;
	window: number[];
	word: number;
	classes: Record<string, Score>;
	over: string[];
	flag: { cls: string; value: number; alternative: number[] } | null;
}
/** A word of the model's own reference (model.reference.words). */
export interface ReferenceWord {
	units: number[];
	/** false between the letter names that open some suras */
	stoppableAfter?: boolean;
	forms: { start: string; end: string; mode: string; crossAyah?: unknown; wajh?: unknown; units: number[] }[];
}

/** One head against one path: LL(path), and ll(i, j, W), the likelihood with units i to j replaced by W. */
function scorer({ values, frames: T, classes }: Head, P: number[], foldBar: boolean, only = false) {
	if (classes !== V) throw Error(`feedback: ${classes} classes, expected ${V}`);
	const L = Float64Array.from(values),
		U = P.length,
		M = Array.from;
	if (foldBar)
		for (let t = 0; t < T; t++) {
			const o = t * V;
			L[o] = add(L[o], L[o + BAR]);
			L[o + BAR] = INF;
		}
	// forward: aL[u] in unit u, aB[u] in the blank before unit u; backward: bL, bB the same places, this frame included
	const grid = (n: number) => M({ length: n }, () => new Float64Array(T).fill(INF)),
		aL = grid(U),
		aB = grid(U + 1),
		bL = grid(U),
		bB = grid(U + 1);
	for (let t = 0; t < T; t++) {
		const o = t * V,
			bl = L[o],
			p = t - 1;
		for (let u = 0; u <= U; u++) {
			aB[u][t] = bl + (t ? add(aB[u][p], u ? aL[u - 1][p] : INF) : u ? INF : 0);
			if (u < U)
				aL[u][t] =
					L[o + P[u]] +
					(t ? add(add(aL[u][p], aB[u][p]), u && P[u] !== P[u - 1] ? aL[u - 1][p] : INF) : u ? INF : 0);
		}
	}
	if (only) return { whole: add(aL[U - 1][T - 1], aB[U][T - 1]), ll: () => INF };
	for (let t = T - 1; t >= 0; t--) {
		const o = t * V,
			bl = L[o],
			n = t + 1,
			last = n === T;
		for (let u = U; u >= 0; u--) {
			bB[u][t] = bl + (last ? (u === U ? 0 : INF) : add(bB[u][n], u < U ? bL[u][n] : INF));
			if (u < U)
				bL[u][t] =
					L[o + P[u]] +
					(last
						? u === U - 1
							? 0
							: INF
						: add(add(bL[u][n], bB[u + 1][n]), u + 1 < U && P[u + 1] !== P[u] ? bL[u + 1][n] : INF));
		}
	}
	const whole = add(aL[U - 1][T - 1], aB[U][T - 1]);
	// A change matters only near where its place is heard. before[i][t]: the most that paths leaving the part before i by frame t
	// can carry; after[j][t]: the same for paths entering the part from j on at frame t or later. Their sum bounds what a band of
	// frames leaves out.
	const before = grid(U + 1),
		after = grid(U + 1);
	for (let u = 0; u <= U; u++) {
		let x = u ? INF : 0;
		for (let t = 0; t < T; t++) before[u][t] = x = add(x, u ? add(aB[u][t], aL[u - 1][t]) : aB[0][t]);
		x = u === U ? 0 : INF;
		for (let t = T - 1; t >= 0; t--) after[u][t] = x = u === U ? 0 : add(x, bL[u][t]);
	}
	const bands = new Map<number, [number, number]>();
	const band = (i: number, j: number): [number, number] => {
		const key = i * (U + 1) + j,
			had = bands.get(key);
		if (had) return had;
		const under = whole - WIDE;
		let lo = 0,
			hi = T;
		if (i) while (lo < T - 1 && before[i][lo] + after[j][0] < under) lo++;
		if (j < U) while (hi > lo + 1 && before[i][T - 1] + after[j][hi - 1] < under) hi--;
		bands.set(key, [lo, hi]);
		return [lo, hi];
	};
	const ll = (i: number, j: number, W: number[]): number => {
		const [lo, hi] = band(i, j);
		if (lo || hi < T) {
			const v = over(i, j, W, lo, hi);
			if (v > whole - WIDE + 41) return v; // what was left out is more than 40 nats below it
		}
		return over(i, j, W, 0, T);
	};
	const over = (i: number, j: number, W: number[], lo: number, hi: number): number => {
		const m = W.length,
			l = new Float64Array(m).fill(INF),
			b = new Float64Array(m).fill(INF),
			next = j < U ? P[j] : -1,
			from = i ? P[i - 1] : -1;
		let sum = INF;
		for (let t = lo; t <= hi; t++) {
			const p = t - 1,
				o = t * V;
			// everything before the window has just ended at frame p: how it may enter a unit x at frame t
			const enter = (x: number) => (t ? add(aB[i][p], i && x !== from ? aL[i - 1][p] : INF) : i ? INF : 0);
			const left = m ? add(b[m - 1], W[m - 1] !== next ? l[m - 1] : INF) : enter(next);
			if (t === hi) return next < 0 ? left : t < T && left !== INF ? add(sum, left + bL[j][t]) : sum;
			if (next >= 0 && left !== INF) sum = add(sum, left + bL[j][t]);
			for (let q = m - 1; q >= 0; q--) {
				// from the last unit back, so l[q - 1] and b[q - 1] are still last frame's
				const into = q ? add(b[q - 1], W[q] !== W[q - 1] ? l[q - 1] : INF) : enter(W[0]);
				b[q] = L[o] + add(b[q], l[q]);
				l[q] = L[o + W[q]] + add(l[q], into);
			}
		}
		return sum;
	};
	return { whole, ll };
}

/** Steps 4 to 6: the places checked, and every change tried there. */
function* changes(P: number[], i: number): Generator<[number, number[], string]> {
	const j = i + (isVowel(P[i + 1]) ? 2 : 1),
		W = P.slice(i, j),
		put = (q: number, n: number, ...x: number[]) => [...W.slice(0, q), ...x, ...W.slice(q + n)];
	for (let q = 0; q < W.length; q++) {
		const u = W[q],
			v = isVowel(u);
		for (let x = v ? 31 : 2; x <= (v ? 36 : 30); x++)
			if (x !== u)
				yield [
					j,
					put(q, 1, x),
					!v ? 'cons_sub' : x === u + 3 ? 'short_to_long' : x === u - 3 ? 'long_to_short' : 'vowel_sub',
				];
		yield [j, put(q, 1), v ? 'vowel_del' : 'cons_del'];
		if (isConsonant(u) && !isVowel(W[q + 1]))
			for (let x = 31; x <= 36; x++) yield [j, put(q + 1, 0, x), 'vowel_ins'];
	}
}

/**
 * heads: { log_probs, inter1_log_probs } of the whole take. calibration: the loaded model's, parsed. units, words: the ayah's
 * expected units (word bars included) and the word of each. optIn: checks chosen beyond the validated ones.
 * Returns { path, pathWord, sites }; a site with `flag` is one to show: { cls, value, alternative }.
 */
export function check({
	heads,
	calibration,
	context,
	units,
	words,
	preset = 'strict',
	optIn = [],
}: {
	heads: Heads;
	calibration: Calibration;
	context: string;
	units: number[];
	words: number[];
	preset?: string;
	optIn?: string[];
}): { path: number[]; pathWord: number[]; sites: Site[] } {
	const cal = calibration.contexts[context],
		at = units.map((_, i) => i).filter((i) => units[i] !== BAR),
		P = at.map((i) => units[i]),
		pathWord = at.map((i) => words[i]);
	const A = scorer(heads.log_probs, P, false),
		B = scorer(heads.inter1_log_probs, P, true),
		[lo, hi] = cal.fusion.clip,
		a = (c: string) => cal.fusion.a[c] ?? cal.fusion.a.default,
		sites: Site[] = [];
	for (let i = 0; i < P.length; i++) {
		if (!isLetter(P[i])) continue;
		const classes: Record<string, Score> = {};
		let window: number[] = [];
		for (const [j, W, cls] of changes(P, i)) {
			window = P.slice(i, j);
			const la = A.ll(i, j, W) - A.whole,
				lb = B.ll(i, j, W) - B.whole;
			let v = a(cls) * la + (1 - a(cls)) * lb;
			v = Number.isNaN(v) ? -30 : v;
			v = Math.min(hi, Math.max(lo, v));
			if (!classes[cls] || v > classes[cls].value) classes[cls] = { value: v, alternative: W, a: la, b: lb };
		}
		let flag: Site['flag'] = null;
		const over: string[] = [];
		for (const cls of calibration.classes) {
			const x = classes[cls],
				s = cal.sites[cls];
			if (!x || !(x.value > s.thresholds[preset])) continue;
			if (
				s.status !== 'validated' &&
				!(optIn.includes(cls) && ['experimental', 'unverified'].includes(s.status))
			)
				continue;
			over.push(cls);
			if (!flag || x.value > flag.value) flag = { cls, value: x.value, alternative: x.alternative };
		}
		sites.push({ i, window, word: pathWord[i], classes, over, flag });
	}
	return { path: P, pathWord, sites };
}

/** How likely a whole take is under these units (no word bars), on one head. */
export const likelihood = (head: Head, units: number[]): number => scorer(head, units, false, true).whole;
