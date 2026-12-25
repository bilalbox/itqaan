// Follows a recitation of known text. No DOM here: the worker and the Node tests both use it.
// Audio in (16 kHz) -> features -> model (letter probabilities, 40 ms a frame) -> best path through the expected words.
import type { LookAlike } from '../lib/types.ts';
import type { Expected, Heard, Swap } from './messages.ts';

export const RATE = 16000,
	HOP = 160,
	SUB = 4,
	STEP = HOP * SUB; // samples per model frame
const LET = 'ءابتثجحخدذرزسشصضطظعغفقكلمنهوي',
	SEP = 30,
	V = 31;
const FOLD: Record<string, string> = { أ: 'ا', إ: 'ا', آ: 'ا', ٱ: 'ا', ى: 'ي', ئ: 'ي', ؤ: 'و', ة: 'ه' };
export const letters = (w: string) =>
	[...w]
		.map((c) => FOLD[c] ?? c)
		.filter((c) => LET.includes(c))
		.join('');
const toks = (w: string) => [...letters(w)].map((c) => LET.indexOf(c) + 1);

// the mushaf spells some sounds two ways (small alif or full, small ya or full, open or closed ta): those are not different words
const sound = (w: string) =>
	letters(
		w
			.replace(/[وى]\u0670/g, 'ا')
			.replace(/\u0670/g, 'ا')
			.replace(/[\u06e6\u06e7]/g, 'ي')
			.replace(/\u06e5/g, 'و')
			.replace(/ة/g, 'ت')
			.replace(/وا\u06df?\u0652?$/, 'و')
			.replace(/ى/g, 'ا'),
	)
		.replace(/ا+/g, 'ا')
		.replace(/ي+/g, 'ي');
const say = (ws: string[]) => ws.map(sound).join(' ');
/** the look-alike wordings worth listening for in one ayah; at: where its words start in the follower's list */
export function swapsOf(v: { mt: LookAlike[] }, at: number): Swap[] {
	const out: Swap[] = [];
	for (const m of v.mt) {
		if (!m.n || m.n > 4) continue;
		const mine = say(m.here.mid.map((x) => x[0])),
			seen = new Set([mine, '']);
		const alts = m.there
			.map((r) => r.mid.map((x) => x[0]))
			.filter((r) => {
				const k = say(r);
				return !seen.has(k) && seen.add(k);
			});
		if (alts.length) out.push({ i: at + m.i, n: m.n, alts });
	}
	return out;
}

// ---------------------------------------------------------------- features: Kaldi-style 80-bin log mel, 25 ms every 10 ms
const N = 512,
	WIN = 400,
	BINS = 80;
const povey = Float64Array.from(
	{ length: WIN },
	(_, i) => (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1))) ** 0.85,
);
const mel = (f: number) => 1127 * Math.log(1 + f / 700),
	bank = (() => {
		const lo = mel(20),
			d = (mel(RATE / 2 - 400) - lo) / (BINS + 1),
			out: [number, number[]][] = [];
		for (let b = 0; b < BINS; b++) {
			const l = lo + b * d,
				c = l + d,
				r = c + d;
			let at = -1;
			const w: number[] = [];
			for (let k = 0; k < N / 2; k++) {
				const m = mel((k * RATE) / N);
				if (m > l && m < r) {
					if (at < 0) at = k;
					w.push(m <= c ? (m - l) / d : (r - m) / d);
				}
			}
			out.push([at, w]);
		}
		return out;
	})();
const rev = Uint16Array.from({ length: N }, (_, i) => {
	let r = 0;
	for (let b = 0; b < 9; b++) r |= ((i >> b) & 1) << (8 - b);
	return r;
});
const COS = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N)),
	SIN = Float64Array.from({ length: N / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / N));
const re = new Float64Array(N),
	im = new Float64Array(N),
	fr = new Float64Array(WIN);
export function fbank(x: Float32Array): Float32Array<ArrayBuffer> {
	const T = Math.floor((x.length + HOP / 2) / HOP),
		out = new Float32Array(T * BINS),
		L = x.length;
	if (L < WIN) return new Float32Array(0);
	for (let t = 0; t < T; t++) {
		const s = t * HOP + HOP / 2 - WIN / 2;
		let mean = 0;
		for (let i = 0; i < WIN; i++) {
			let j = s + i;
			if (j < 0) j = -j - 1;
			else if (j >= L) j = 2 * L - 1 - j;
			mean += fr[i] = x[j];
		}
		mean /= WIN;
		for (let i = 0; i < WIN; i++) fr[i] -= mean;
		for (let i = WIN - 1; i > 0; i--) fr[i] -= 0.97 * fr[i - 1];
		fr[0] -= 0.97 * fr[0];
		re.fill(0);
		im.fill(0);
		for (let i = 0; i < WIN; i++) re[rev[i]] = fr[i] * povey[i];
		for (let n = 2; n <= N; n <<= 1)
			for (let h = n >> 1, q = N / n, a = 0; a < N; a += n)
				for (let k = 0; k < h; k++) {
					const c = COS[k * q],
						z = -SIN[k * q],
						p = a + k,
						r = p + h,
						u = re[r] * c - im[r] * z,
						v = re[r] * z + im[r] * c;
					re[r] = re[p] - u;
					im[r] = im[p] - v;
					re[p] += u;
					im[p] += v;
				}
		for (let b = 0; b < BINS; b++) {
			const [at, w] = bank[b];
			let e = 0;
			for (let k = 0; k < w.length; k++) e += w[k] * (re[at + k] ** 2 + im[at + k] ** 2);
			out[t * BINS + b] = Math.log(Math.max(e, 1.1920929e-7));
		}
	}
	return out;
}

// ---------------------------------------------------------------- any microphone rate -> 16 kHz, in a stream
export class Resampler {
	private r: number;
	private half: number;
	private buf: Float32Array;
	private pos: number;
	constructor(from: number) {
		this.r = from / RATE;
		this.half = Math.ceil(16 * Math.max(1, this.r));
		this.buf = new Float32Array(this.half);
		this.pos = this.half;
	}
	push(x: Float32Array): Float32Array {
		if (this.r === 1) return x;
		const b = new Float32Array(this.buf.length + x.length);
		b.set(this.buf);
		b.set(x, this.buf.length);
		const out: number[] = [],
			c = Math.min(1, 1 / this.r) * 0.94,
			h = this.half;
		for (; this.pos + h < b.length; this.pos += this.r) {
			const p = this.pos,
				i0 = Math.floor(p);
			let s = 0;
			for (let i = i0 - h + 1; i <= i0 + h; i++) {
				const d = i - p,
					a = Math.PI * d * c;
				s +=
					b[i] * (Math.abs(d) < 1e-9 ? 1 : Math.sin(a) / a) * (0.5 + 0.5 * Math.cos((Math.PI * d) / (h + 1)));
			}
			out.push(s * c);
		}
		const cut = Math.max(0, Math.floor(this.pos) - h);
		this.buf = b.slice(cut);
		this.pos -= cut;
		return Float32Array.from(out);
	}
}

// ---------------------------------------------------------------- the follower
// Costs are in the model's own log units: how much better the audio must fit "a mistake" than the true text.
export const COST = {
	skip: 5.5,
	more: 2,
	swap: 2.5,
	again: 6,
	ayah: 12,
	leap: 16,
	other: 4,
	frame: 0.7,
	open: 1,
};
const LAG = 8,
	BACK = 14,
	AHEAD = 60,
	MAX = 12 * RATE,
	LEFT = RATE; // frames before a word counts as finished; words in reach; longest window; audio kept before it
const OPEN = ['بسم الله الرحمن الرحيم', 'اعوذ بالله من الشيطن الرجيم'].map((s) => s.split(' '));

interface Unit {
	from: number;
	to: number;
	k: number[];
	cost: number;
	alt: number;
	s: number;
	open: boolean;
}
interface Step {
	u: Unit;
	from: number;
	to: number;
	open: boolean;
}

export class Follower {
	private c: typeof COST;
	private w: { k: number[]; a: boolean }[];
	private swaps: Swap[];
	private lead: number;
	private begun = false;
	pos: number;
	buf: Float32Array;
	fresh: number;
	stray = 0;
	/** where buf starts in the stream, in samples */
	at: number;
	// words: [{ t: text, a: true when it opens an ayah }]; swaps: [{ i, n, alts: [[word, …], …] }]
	constructor(words: Pick<Expected, 't' | 'a'>[], swaps: Swap[], cost: Partial<typeof COST> = {}) {
		this.c = { ...COST, ...cost };
		this.w = words.map((x) => ({ k: toks(x.t), a: x.a }));
		this.swaps = swaps;
		this.pos = 0;
		this.buf = new Float32Array(0);
		this.lead = 0;
		this.fresh = 0;
		this.at = 0;
	}
	extend(words: Pick<Expected, 't' | 'a'>[], swaps: Swap[]) {
		const at = this.w.length;
		this.w.push(...words.map((x) => ({ k: toks(x.t), a: x.a })));
		this.swaps.push(...swaps.map((s) => ({ ...s, i: s.i + at })));
	}
	/** points at word i, and throws away the audio held: what follows is new */
	seek(i: number) {
		this.begun = false;
		this.pos = i;
		this.at += this.buf.length;
		this.buf = new Float32Array(0);
		this.lead = 0;
		this.fresh = 0;
	}
	push(x: Float32Array) {
		const b = new Float32Array(this.buf.length + x.length);
		b.set(this.buf);
		b.set(x, this.buf.length);
		this.buf = b;
		this.fresh += x.length;
	}
	graph() {
		const a = Math.max(0, this.pos - BACK),
			z = Math.min(this.w.length, this.pos + AHEAD),
			n = z - a + 1,
			units: Unit[] = [];
		const add = (from: number, to: number, ws: number[][], cost: number, alt: number) => {
			const k: number[] = [];
			for (const w of ws) k.push(SEP, ...w);
			if (k.length > 1) units.push({ from, to, k, cost, alt, s: 0, open: false });
		};
		for (let i = a; i < z; i++) {
			add(i - a, i - a + 1, [this.w[i].k], 0, -1);
			if (this.w[i].a) for (const o of OPEN) add(i - a, i - a, o.map(toks), this.c.open, -2);
		}
		this.swaps.forEach((s, j) => {
			if (s.i >= a && s.i + s.n <= z)
				s.alts.forEach((alt, m) => {
					add(s.i - a, s.i - a + s.n, alt.map(toks), this.c.swap, j * 100 + m);
				});
		});
		return { a, n, units };
	}
	/** decode, when the model was given only the first n samples: what arrived meanwhile waits for the next round */
	decodeFirst(n: number, lp: Float32Array, T: number): Heard[] {
		const late = this.buf.slice(n);
		this.buf = this.buf.slice(0, n);
		const ev = this.decode(lp, T);
		if (late.length) {
			const fresh = this.fresh;
			this.push(late);
			this.fresh = fresh;
		}
		return ev;
	}
	/** lp: letter log-probabilities for this.buf, T frames. Returns the events that are now certain. */
	decode(lp: Float32Array, T: number, final = false): Heard[] {
		const t0 = Math.round(this.lead / STEP),
			F = T - t0;
		if (F < 4) return [];
		const { a, n, units } = this.graph(),
			c = this.c;
		let S = 2 * n; // states: n blanks, n strays, then the units' letters
		for (const u of units) {
			u.s = S;
			S += u.k.length * 2 - 1;
		}
		let cur = new Float64Array(S).fill(-Infinity),
			nxt = new Float64Array(S);
		const bp = new Int32Array(F * S).fill(-1),
			via = new Int32Array(F * n),
			end = new Float64Array(n),
			src = new Int32Array(n);
		// node score before each frame: best way to have just finished everything up to word i; src holds the state it came from
		const nodes = (t: number) => {
			if (t < 0) {
				end.fill(-Infinity);
				end[this.pos - a] = 0;
				src.fill(-1);
			} else {
				for (let i = 0; i < n; i++) {
					end[i] = cur[i];
					src[i] = i;
					if (cur[n + i] > end[i]) {
						end[i] = cur[n + i];
						src[i] = n + i;
					}
				}
				for (const u of units) {
					const e = u.s + u.k.length * 2 - 2;
					if (cur[e] > end[u.to]) {
						end[u.to] = cur[e];
						src[u.to] = e;
					}
				}
			}
			const e0 = end.slice(),
				s0 = src.slice();
			let best = 0;
			for (let i = 1; i < n; i++) if (e0[i] > e0[best]) best = i;
			for (let i = 0; i < n; i++) {
				let v = e0[i],
					s = s0[i];
				for (let d = 1; d <= 3 && d <= i; d++) {
					const x = e0[i - d] - c.skip - c.more * (d - 1);
					if (x > v) {
						v = x;
						s = s0[i - d];
					}
				}
				for (let d = 1; d < 12 && i + d < n; d++) {
					const x = e0[i + d] - c.again;
					if (x > v) {
						v = x;
						s = s0[i + d];
					}
				}
				const far = e0[best] - (this.w[a + i]?.a ? c.ayah : c.leap);
				if (far > v) {
					v = far;
					s = s0[best];
				} // lost: pick the reader up wherever they are
				end[i] = v;
				src[i] = s;
			}
			if (t >= 0) via.set(src, t * n);
		};
		nodes(-1);
		for (let t = 0; t < F; t++) {
			const o = (t0 + t) * V,
				B = t * S,
				blank = lp[o];
			let top = lp[o];
			for (let j = 1; j < V; j++) if (lp[o + j] > top) top = lp[o + j];
			nxt.fill(-Infinity);
			for (let i = 0; i < n; i++) {
				const e = end[i];
				if (e > -1e30) {
					nxt[i] = e + blank;
					bp[B + i] = -2 - i;
				}
				const f = cur[n + i],
					g = e - c.other;
				if (Math.max(f, g) > -1e30) {
					nxt[n + i] = Math.max(f, g) + top - c.frame;
					bp[B + n + i] = f > g ? n + i : -2 - i;
				}
			}
			for (const u of units) {
				const e = end[u.from] - u.cost,
					L = u.k.length * 2 - 1;
				for (let q = 0; q < L; q++) {
					const s = u.s + q;
					let v = cur[s],
						b = s;
					if (q && cur[s - 1] > v) {
						v = cur[s - 1];
						b = s - 1;
					}
					if (!(q & 1)) {
						if (q > 1 && u.k[q >> 1] !== u.k[(q >> 1) - 1] && cur[s - 2] > v) {
							v = cur[s - 2];
							b = s - 2;
						}
						if (q < 3 && e > v) {
							v = e;
							b = -2 - u.from;
						}
					} // the word break may go unheard
					if (v > -1e30) {
						nxt[s] = v + (q & 1 ? blank : lp[o + u.k[q >> 1]]);
						bp[B + s] = b;
					}
				}
			}
			[cur, nxt] = [nxt, cur];
			nodes(t);
		}
		let s = 0;
		for (let i = 1; i < S; i++) if (cur[i] > cur[s]) s = i;
		// walk back: the units along the best path, with the frames they cover
		const path: Step[] = [];
		const unitOf = (s: number) => units.find((u) => s >= u.s && s < u.s + u.k.length * 2 - 1) ?? null;
		let u = s >= 2 * n ? unitOf(s) : null,
			last = F - 1,
			stray = 0;
		const whole = u && s === u.s + u.k.length * 2 - 2;
		if (u && !whole) u.open = true;
		for (let t = F - 1; t >= 0; t--) {
			if (s >= n && s < 2 * n) stray++;
			const b = bp[t * S + s];
			if (b <= -2) {
				if (u) path.push({ u, from: t, to: last, open: u.open });
				u = null;
				if (!t) break;
				s = via[(t - 1) * n + (-2 - b)];
				last = t - 1;
				if (s >= 2 * n) u = unitOf(s);
				if (u) u.open = false;
			} else s = b;
		}
		path.reverse();
		// certain = finished a little while ago; after a mistake, only once the words that follow it have been heard too
		const done = path.filter((p) => !p.open && (final || p.to <= F - 1 - LAG)),
			ev: Heard[] = [];
		let at = this.pos,
			upTo = -1;
		const odd = (p: Step, at: number) => p.u.alt >= 0 || (p.u.alt === -1 && a + p.u.from !== at);
		let keep = done.length;
		for (let i = 0, x = this.pos; i < done.length; i++) {
			const p = done[i];
			const far = a + p.u.from - x;
			if (odd(p, x) && !final && done.length - i < (far > 3 || far < 0 ? 3 : 2)) {
				keep = i;
				break;
			}
			x = a + p.u.to;
		}
		for (const p of done.slice(0, keep)) {
			const from = a + p.u.from,
				to = a + p.u.to;
			upTo = p.to;
			if (p.u.alt === -2) continue;
			if (this.begun && from > at && from - at <= 3)
				for (let i = at; i < from; i++) ev.push({ type: 'skip', i });
			else if (from !== at) ev.push({ type: 'move', from: at, to: from });
			this.begun = true; // words missing before the first one heard are where the reader started, not a slip
			if (p.u.alt >= 0) {
				const w = this.swaps[Math.floor(p.u.alt / 100)];
				ev.push({ type: 'swap', i: from, n: to - from, alt: w.alts[p.u.alt % 100].join(' ') });
			} else
				ev.push({
					type: 'word',
					i: from,
					t0: this.at + (t0 + p.from) * STEP,
					t1: this.at + (t0 + p.to + 1) * STEP,
				});
			at = to;
		}
		this.pos = at;
		let cut = 0; // samples no longer needed
		if (upTo >= 0) cut = (t0 + upTo + 1) * STEP;
		else if (!path.length || this.buf.length > MAX)
			cut = Math.max(this.lead, this.buf.length - (path.length ? 8 : 2) * RATE);
		if (cut) {
			const from = Math.max(0, Math.floor((cut - LEFT) / STEP) * STEP);
			this.lead = Math.max(0, Math.round((cut - from) / STEP) * STEP);
			this.buf = this.buf.slice(from);
			this.at += from;
		}
		this.stray = stray;
		return ev;
	}
}
