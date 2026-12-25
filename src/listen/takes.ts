// Cuts the stream into takes for the vowel check: one ayah each, recited in order from its start to a stop at its end. An ayah
// that was joined to its neighbour, repeated, or already has a slip marked in it gives no take: the check could not read it fairly.
import { RATE } from './engine.ts';
import type { Expected, Heard, Take } from './messages.ts';

const HOP = RATE / 50,
	PAUSE = 0.26 * RATE,
	BREAK = 0.12 * RATE,
	KEEP = 100 * RATE,
	EDGE = 0.25 * RATE,
	ECHO = 0.25 * RATE; // 20 ms steps; a stop inside an ayah; enough silence where an ayah is known to end; audio kept; silence left at both ends
/** An ayah being recited: from word i, the samples each word covers; prev: where the word before it ended. */
interface Run {
	i: number;
	w: [number, number][];
	prev?: number;
}

export class Takes {
	private open: boolean[];
	private k: string[];
	private at: number;
	private buf: Float32Array[];
	private n: number;
	private wait: Run[];
	private run: Run | null;
	private echo = false;
	private last?: number;
	constructor(words: Expected[], at: number) {
		this.open = words.map((x) => x.a);
		this.k = words.map((x) => x.k);
		this.at = at;
		this.buf = [];
		this.n = 0;
		this.wait = [];
		this.run = null;
	}
	extend(words: Expected[]) {
		this.open.push(...words.map((x) => x.a));
		this.k.push(...words.map((x) => x.k));
	}
	drop() {
		this.run = null;
		this.echo = false;
	}
	push(x: Float32Array) {
		this.buf.push(x);
		this.n += x.length;
		while (this.n - this.buf[0].length > KEEP) {
			const y = this.buf.shift()!;
			this.n -= y.length;
			this.at += y.length;
		}
	}
	follow(ev: Heard[]) {
		for (const e of ev) {
			if (
				e.type === 'move' &&
				this.run &&
				e.to === e.from - 1 &&
				e.to === this.run.i + this.run.w.length - 1
			) {
				this.echo = true;
				continue;
			} // a held word heard twice, unless a pause came first
			if (e.type !== 'word') {
				this.run = null;
				continue;
			}
			if (this.echo) {
				this.echo = false;
				const w = this.run?.w.at(-1);
				if (this.run && w && e.i === this.run.i + this.run.w.length - 1 && e.t0 - w[1] < ECHO) {
					this.last = w[1] = e.t1;
					continue;
				}
				this.run = null;
			}
			if (this.open[e.i]) this.run = { i: e.i, w: [], prev: this.last };
			else if (!this.run || e.i !== this.run.i + this.run.w.length) this.run = null;
			this.last = e.t1;
			if (!this.run) continue;
			this.run.w.push([e.t0, e.t1]);
			if (this.open[e.i + 1] ?? true) {
				this.wait.push(this.run);
				this.run = null;
			}
		}
	}
	/** Takes whose closing silence has been heard; with all, also what was said right before listening stopped. */
	ready(all = false): Take[] {
		const out: Take[] = [];
		this.wait = this.wait.filter((r) => {
			const end = r.w.at(-1)![1],
				have = this.at + this.n;
			if (have < end + 1.8 * RATE && !all) return true;
			const k = this.cut(r, end);
			if (k) out.push(k);
			return false;
		});
		return out;
	}
	private cut(r: Run, end: number): Take | null {
		const from = Math.max(this.at, r.w[0][0] - 1.2 * RATE, (r.prev ?? 0) - 0.1 * RATE),
			to = Math.min(this.at + this.n, end + 1.8 * RATE);
		if (r.w[0][0] < this.at) return null;
		const x = new Float32Array(this.n);
		let o = 0;
		for (const b of this.buf) {
			x.set(b, o);
			o += b.length;
		}
		const a = x.subarray(from - this.at, to - this.at),
			F = Math.floor(a.length / HOP),
			rms = new Float32Array(F);
		for (let i = 0; i < F; i++) {
			let s = 0;
			for (let j = i * HOP; j < i * HOP + HOP; j++) s += a[j] * a[j];
			rms[i] = Math.sqrt(s / HOP);
		}
		const by = rms.slice().sort(),
			loud = by[Math.floor(F * 0.8)],
			hush = Math.min(loud * 0.25, Math.max(loud * 0.1, by[Math.floor(F * 0.04)] * 2.2)),
			still = (v: number) => v < hush,
			gaps: [number, number][] = []; // hush allows for an echoing room; [first, after last] step of each silence long enough to be a stop
		for (let i = 0, s = -1; i <= F; i++) {
			if (i < F && still(rms[i])) {
				if (s < 0) s = i;
			} else if (s >= 0) {
				if ((i - s) * HOP >= BREAK || !s || i === F) gaps.push([s, i]);
				s = -1;
			}
		}
		const at = (t: number) => (t - from) / HOP,
			first = gaps.findLast((g) => g[1] <= at(r.w[0][1]) && g[0] <= at(r.w[0][0]) + 10),
			last = gaps.find((g) => g[1] > at(end) && g[0] >= at(end) - 10);
		if (!first || !last) return null;
		const stops: number[] = [];
		for (const g of gaps)
			if (g[0] >= first[1] && g[1] <= last[0] && (g[1] - g[0]) * HOP >= PAUSE)
				stops.push(
					Math.max(
						0,
						r.w.findLastIndex((w) => at(w[1]) <= g[1]),
					),
				);
		const p = Math.max(0, first[1] * HOP - EDGE),
			q = Math.min(a.length, last[0] * HOP + EDGE);
		return { k: this.k[r.i], words: r.w.length, stops: [...new Set(stops)], pcm: a.slice(p, q) };
	}
}
