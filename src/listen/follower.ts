// Follows a recitation of known text, from what the model hears in each 40 ms (the probability of every sound). It finds the best
// path through the expected words. It says where the reader is and never whether they were right: that is judge.ts, once the ayah
// has ended. No DOM here: the tests use it in Node.
import type { Spoken } from './spoken.ts';

export const FRAME = 640; // samples of 16 kHz audio in a frame of the model
const V = 38,
	BAR = 1;

/** A word expected: how it sounds, and whether it opens an ayah. */
export interface Word {
	say: Spoken;
	a: boolean;
}
/** A look-alike wording worth listening for: at word i, in place of n words. */
export interface Swap {
	i: number;
	n: number;
	alts: { text: string; say: Spoken[] }[];
}
/** What was heard. Frames are counted from the start of the listening. */
export type Heard =
	| { type: 'word'; i: number; t0: number; t1: number; units: number[]; stray?: boolean }
	| {
			type: 'swap';
			i: number;
			n: number;
			alt: number;
			swap: number;
			t0: number;
			t1: number;
			units: number[];
			/** something else was said just before it: a false start, say */
			stray?: boolean;
	  };

// In the model's own log units: how much better the sound must fit something else than the words in order.
export const COST = {
	skip: 7,
	more: 2,
	swap: 3,
	again: 7,
	ayah: 14,
	leap: 18,
	other: 5,
	frame: 1,
};
/** words in reach: a reader may start well into an ayah */
export const AHEAD = 80;
const LAG = 6, // frames before a word counts as finished
	BACK = 14,
	REST = 12, // frames of silence that settle an ayah's last word
	LEADIN = 5, // words before a corrected one that may be said with it
	SETTLED = 12, // words since a leap, after which the reader is taken to have meant it
	NEAR = 3, // words: a reader who puts something right goes back about this far
	MAX = 300; // the longest window, in frames

interface Unit {
	from: number;
	to: number;
	k: number[];
	cost: number;
	alt: number;
	swap: number;
	s: number;
}

export class Follower {
	pos = 0;
	/** words were heard that are not certain yet */
	unsure = false;
	/** something else was said after the last word heard */
	stray = false;
	#words: Word[];
	#swaps: Swap[];
	#c: typeof COST;
	#rows: Float32Array[] = [];
	/** the frame the first row is */
	#at = 0;
	/** Where the reader was before a leap ahead, and the words heard since: they may have slipped into a place that reads alike. */
	#leapt: { from: number; since: number } | null = null;
	/** Words the reader was just corrected on: where saying them again may begin, where it ends, and where they had got to. */
	#recall: { home: number; into: Set<number>; out: Set<number> } | null = null;

	constructor(words: Word[], swaps: Swap[], cost: Partial<typeof COST> = {}) {
		this.#words = [...words];
		this.#swaps = [...swaps];
		this.#c = { ...COST, ...cost };
	}
	extend(words: Word[], swaps: Swap[]) {
		const at = this.#words.length;
		this.#words.push(...words);
		this.#swaps.push(...swaps.map((s) => ({ ...s, i: s.i + at })));
	}
	/** Points at word i: what follows, from frame at on, is new. */
	seek(i: number, at: number) {
		this.#recall = this.#leapt = null;
		this.pos = i;
		this.again(at);
	}
	/** What follows, from frame at on, is new; the place stays. */
	again(at: number) {
		this.unsure = this.stray = false;
		this.#rows = [];
		this.#at = at;
	}
	/**
	 * The reader was corrected on these words (from, to: both counted) and may say them again, or go on. The place stays where it is:
	 * the next ayah may begin just as this one goes on after them.
	 */
	recall(spans: [from: number, to: number][]) {
		const into = new Set<number>();
		for (const [from, to] of spans) {
			for (let i = Math.max(0, from - LEADIN); i <= from; i++) into.add(i);
			into.add(to + 1); // or they go on from there
		}
		this.#recall = { home: this.pos, into, out: new Set(spans.map(([, to]) => to + 1)) };
	}
	/** How many words on from x is y? To a corrected word and back again is no distance. */
	#far(x: number, y: number): number {
		const r = this.#recall;
		if (r && y === r.home && r.out.has(x)) return 0;
		if (r && x === r.home && y < x && r.into.has(y)) return -1;
		return y - x;
	}
	/** The first word of the ayah this one is in: whoever puts something right may begin there. */
	#opening(i: number): number {
		while (i > 0 && !this.#words[i]?.a) i--;
		return i;
	}
	#graph() {
		const r = this.#recall;
		const back = Math.min(this.#opening(this.pos - 1), this.#opening(this.#leapt?.from ?? this.pos));
		const a = Math.max(0, Math.min(this.pos - BACK, back, ...(r?.into ?? [])));
		const z = Math.min(this.#words.length, Math.max(this.pos, r?.home ?? 0) + AHEAD);
		const units: Unit[] = [];
		const add = (from: number, to: number, ks: number[][], cost: number, swap = -1, alt = -1) => {
			const seen = new Set<string>();
			for (const k of ks) {
				if (!k.length || seen.has(k.join())) continue;
				seen.add(k.join());
				units.push({ from, to, k, cost, swap, alt, s: 0 });
			}
		};
		for (let i = a; i < z; i++) {
			const { mid, end, start, alone } = this.#words[i].say;
			add(i - a, i - a + 1, [mid, end, start, alone], 0);
		}
		this.#swaps.forEach((s, j) => {
			if (s.i < a || s.i + s.n > z) return;
			s.alts.forEach(({ say }, m) => {
				const all = (first: 'mid' | 'start', last: 'mid' | 'end') =>
					say.flatMap((w, n) =>
						n === say.length - 1 ? (n ? w[last] : w[first === 'start' ? first : last]) : n ? w.mid : w[first],
					);
				add(
					s.i - a,
					s.i - a + s.n,
					[all('mid', 'mid'), all('mid', 'end'), all('start', 'mid')],
					this.#c.swap,
					j,
					m,
				);
			});
		});
		return { a, n: z - a + 1, units };
	}
	/** values: rows of 38 log-probabilities, one a frame. Returns what is now certain. */
	push(values: Float32Array): Heard[] {
		for (let o = 0; o < values.length; o += V) {
			const r = values.slice(o, o + V);
			// a word break is no sound: it counts as silence
			r[0] = Math.log(Math.exp(r[0]) + Math.exp(r[BAR]));
			r[BAR] = -Infinity;
			this.#rows.push(r);
		}
		return this.#decode();
	}
	/**
	 * The reader has paused, and is quiet at this frame: whatever they were saying is over. Without this a word stopped on can stay
	 * open, as its sounds may also be the beginning of how it sounds when read on.
	 */
	settle(frame: number): Heard[] {
		return this.#decode(Math.min(this.#rows.length, frame - this.#at));
	}
	#decode(until?: number): Heard[] {
		const paused = until !== undefined;
		const F = until ?? this.#rows.length;
		if (F < 4) return [];
		const { a, n, units } = this.#graph();
		const c = this.#c;
		let S = 2 * n; // states: a silence after each word, something else said after it, then each word's sounds and the gaps in it
		for (const u of units) {
			u.s = S;
			S += u.k.length * 2 - 1;
		}
		const owner = new Int32Array(S).fill(-1);
		units.forEach((u, i) => {
			owner.fill(i, u.s, u.s + u.k.length * 2 - 1);
		});
		let cur = new Float64Array(S).fill(-Infinity);
		let nxt = new Float64Array(S);
		const bp = new Int32Array(F * S).fill(-1);
		const via = new Int32Array(F * n);
		const end = new Float64Array(n);
		const src = new Int32Array(n);
		const recall = this.#recall;
		// the best way to have just finished everything up to word i, and the state it came from
		const nodes = (t: number) => {
			if (t < 0) {
				end.fill(-Infinity);
				end[this.pos - a] = 0;
				src.fill(-1);
			} else {
				for (let i = 0; i < n; i++) {
					const other = cur[n + i] > cur[i];
					end[i] = other ? cur[n + i] : cur[i];
					src[i] = other ? n + i : i;
				}
				for (const u of units) {
					const e = u.s + u.k.length * 2 - 2;
					if (cur[e] > end[u.to]) {
						end[u.to] = cur[e];
						src[u.to] = e;
					}
				}
			}
			const e0 = end.slice();
			const s0 = src.slice();
			let best = 0;
			for (let i = 1; i < n; i++) if (e0[i] > e0[best]) best = i;
			for (let i = 0; i < n; i++) {
				const from = (j: number, cost: number) => {
					if (e0[j] - cost <= end[i]) return;
					end[i] = e0[j] - cost;
					src[i] = s0[j];
				};
				for (let d = 1; d <= 3 && d <= i; d++) from(i - d, c.skip + c.more * (d - 1));
				for (let d = 1; d < 12 && i + d < n; d++) from(i + d, c.again);
				from(best, this.#words[a + i]?.a ? c.ayah : c.leap); // lost: pick the reader up wherever they are
				if (!recall) continue;
				if (recall.into.has(a + i)) from(recall.home - a, c.again);
				if (a + i === recall.home) for (const x of recall.out) from(x - a, 0);
			}
			if (t >= 0) via.set(src, t * n);
		};
		nodes(-1);
		for (let t = 0; t < F; t++) {
			const row = this.#rows[t];
			const B = t * S;
			const quiet = row[0];
			let top = quiet;
			for (let j = 2; j < V; j++) if (row[j] > top) top = row[j];
			nxt.fill(-Infinity);
			for (let i = 0; i < n; i++) {
				// in silence: stay, or just finished
				const stay = cur[i];
				if (end[i] > stay) {
					nxt[i] = end[i] + quiet;
					bp[B + i] = -2 - i;
				} else if (stay > -1e30) {
					nxt[i] = stay + quiet;
					bp[B + i] = i;
				}
				const more = cur[n + i];
				const begin = end[i] - c.other;
				if (Math.max(more, begin) > -1e30) {
					nxt[n + i] = Math.max(more, begin) + top - c.frame;
					bp[B + n + i] = more > begin ? n + i : -2 - i;
				}
			}
			for (const u of units) {
				const enter = end[u.from] - u.cost;
				for (let q = 0; q < u.k.length * 2 - 1; q++) {
					const s = u.s + q;
					let v = cur[s];
					let b = s;
					if (q && cur[s - 1] > v) {
						v = cur[s - 1];
						b = s - 1;
					}
					if (q > 1 && !(q & 1) && u.k[q >> 1] !== u.k[(q >> 1) - 1] && cur[s - 2] > v) {
						v = cur[s - 2];
						b = s - 2;
					}
					if (!q && enter > v) {
						v = enter;
						b = -2 - u.from;
					}
					if (v > -1e30) {
						nxt[s] = v + (q & 1 ? quiet : row[u.k[q >> 1]]);
						bp[B + s] = b;
					}
				}
			}
			[cur, nxt] = [nxt, cur];
			nodes(t);
		}
		let s = 0;
		for (let i = 1; i < (paused ? 2 * n : S); i++) if (cur[i] > cur[s]) s = i;
		// walk back: the words along the best path, with the frames they cover
		const path: { u: Unit; t0: number; t1: number; open: boolean; stray: boolean }[] = [];
		let tail = false; // something else was said after the last of them
		const other = (x: number) => {
			if (x < n || x >= 2 * n) return;
			const after = path.at(-1);
			if (after) after.stray = true;
			else tail = true;
		};
		other(s);
		let u = s >= 2 * n ? units[owner[s]] : null;
		let last = F - 1;
		let open = u !== null; // the last word may still be going on
		for (let t = F - 1; t >= 0; t--) {
			const b = bp[t * S + s];
			if (b > -2) {
				s = b;
				continue;
			}
			if (u) path.push({ u, t0: t, t1: last, open, stray: false });
			open = false;
			if (!t) break;
			s = via[(t - 1) * n + (-2 - b)];
			last = t - 1;
			other(s);
			u = s >= 2 * n ? units[owner[s]] : null;
		}
		path.reverse();
		// certain: finished a little while ago; and after anything out of order, only once more words agree with it
		const done = path.filter((p) => !p.open && p.t1 <= F - 1 - LAG);
		let keep = done.length;
		for (let i = 0, x = this.pos; i < done.length; i++) {
			const far = this.#far(x, a + done[i].u.from);
			const jump = far > 3 || far < -NEAR;
			// another wording, or a word said again, may be the last thing said: then a silence settles it
			const rest = !jump && i === (paused ? done : path).length - 1 && (paused || F - 1 - done[i].t1 >= REST);
			// words that agree from here: in a row, or with a short way back to put something right
			let run = 1;
			while (i + run < done.length) {
				const step = this.#far(a + done[i + run - 1].u.to, a + done[i + run].u.from);
				if (step > 0 || step < (jump ? 0 : -NEAR)) break;
				run++;
			}
			if ((far || done[i].u.swap >= 0) && !rest && run < (jump ? 3 : 2)) {
				keep = i;
				break;
			}
			x = a + done[i].u.to;
		}
		this.unsure = keep < done.length;
		this.stray = tail || keep < path.length;
		const out: Heard[] = [];
		let cut = 0;
		for (const { u, t0, t1, stray } of done.slice(0, keep)) {
			const at = { t0: this.#at + t0, t1: this.#at + t1 + 1, units: u.k, ...(stray ? { stray } : {}) };
			if (u.swap < 0) out.push({ type: 'word', i: a + u.from, ...at });
			else out.push({ type: 'swap', i: a + u.from, n: u.to - u.from, swap: u.swap, alt: u.alt, ...at });
			const far = a + u.from - this.pos;
			if (far > 3) this.#leapt = { from: Math.min(this.pos, this.#leapt?.from ?? this.pos), since: 0 };
			else if (this.#leapt && (a + u.from <= this.#leapt.from || ++this.#leapt.since > SETTLED))
				this.#leapt = null;
			this.pos = a + u.to;
			cut = t1 + 1;
		}
		if (!cut && F > MAX)
			cut = F - 200; // nothing of the text in all that
		else if (!cut && !path.length) cut = Math.max(0, F - 50);
		const r = this.#recall;
		if (r?.out.has(this.pos)) this.pos = r.home;
		else if (r && this.pos > r.home) this.#recall = null; // they have gone on
		this.#rows = this.#rows.slice(cut);
		this.#at += cut;
		return out;
	}
	/** Listening is over: takes the last words as they stand. */
	end(): Heard[] {
		const quiet = new Float32Array(V * (REST + 2)).fill(-20);
		for (let o = 0; o < quiet.length; o += V) quiet[o] = 0;
		return this.push(quiet);
	}
}
