// Listens to a recitation with one model. While the reader recites, what it hears only places them in the text. When they stop at
// the end of an ayah, or pause inside one, the take ends there, judge.ts looks at the whole of it, and the next take begins in that
// same silence: so a reader who pauses is told, and can go back and put it right. The model and the judge are handed in, so that
// tests can stand in for them.
import type { Head } from './feedback.ts';
import { Follower, FRAME, type Heard, type Swap, type Word } from './follower.ts';
import { isPart, type Least, type Slip } from './judge.ts';
import type { Expected } from './swaps.ts';

interface Outputs {
	get(name: string): Head | null;
}
/** the parts of the SDK's session used here: https://sdk.quranlab.ai/docs */
export interface Session {
	push(x: Float32Array): void;
	readonly chunks: AsyncIterable<{ heads: Outputs }>;
	finish(): Promise<Outputs>;
	cancel(): Promise<void>;
	reportRecited(s: number, from: number, to: number): void;
}
/** A take to be judged. Its words and swaps are only those around it. */
export interface Take {
	heads: { log_probs: Head; inter1_log_probs: Head };
	heard: Heard[];
	words: Word[];
	swaps: Swap[];
	/** the word it should begin with, when the reader is going on from the take before */
	from?: number;
	/** they were only pointed there, or were not listened to for a while: less than this missing at its beginning is no slip */
	least?: Least;
	/** the reader stopped by themselves, and was not cut off */
	paused?: boolean;
	/** something else was said after the last word heard */
	stray?: boolean;
}
export interface Text {
	/** how the words sound */
	words: Word[];
	swaps: Swap[];
	/** the same words as the page has them */
	page: Expected[];
}
/** What the page is told. Words count from the start of the text. */
export type Event =
	| { type: 'word'; i: number }
	/** n: a part of the text was passed over, and is so many words long */
	| { type: 'skip'; i: number; n?: number }
	/** without alt: another word, and it is not known which */
	| { type: 'swap'; i: number; n: number; alt?: string };
/** A letter or a vowel that sounded otherwise. */
export interface Sound {
	k: string;
	w: number;
	cls: string;
	was: number[];
	heard: number[];
	/** the word as the page has it, how it should have sounded, and where in that the place is */
	t: string;
	units: number[];
	at: number;
}
export interface Listening {
	/** the rate of the audio pushed */
	rate: number;
	open(): Session;
	judge(take: Take): Promise<Slip[]>;
	/** While the reader recites. turn: which pointing (text or seek) this answers. */
	onHeard(events: Event[], turn: number): void;
	/** The last word they are past, whether it was said as it is or otherwise. */
	onPlace?(i: number, turn: number): void;
	/** Once a take is over: what was left out or said otherwise, and words that were missed while following. turn: of the text. */
	onJudged(events: Event[], turn: number): void;
	onSounds(sounds: Sound[]): void;
	/**
	 * A take has been judged, and what was found passed on, even if that is nothing. turn: the pointing it was recited under.
	 * reached: the word after the furthest one in it.
	 */
	onSettled?(turn: number, reached: number): void;
	/** the device has fallen behind the reader */
	onLate(): void;
	onError(e: unknown): void;
}

const QUIET = 0.3; // seconds of silence that end an ayah
const PAUSE = 0.7; // and that end a take inside one
const SETTLED = 15; // frames into a pause at which the last word is over: less than PAUSE, so nothing said after it
const LEAD = 12; // frames kept before the first word of a take
const IDLE = 1500; // frames with nothing of the text in them, after which a take begins again
const FULL = 750; // frames after which a take also ends where only the model hears a stop: noise can hide the silence
const LONG = 3000; // the longest take, in frames: what judging needs grows with its square
const BACK = 10; // seconds: the most that is listened to again after so long a take
const BEHIND = 8; // seconds
const LOST = 80; // ms of sound lost, after which a take is not judged: the holes would pass for slips

interface Open {
	session: Session;
	audio: Float32Array[];
	loudness: Loudness;
	samples: number;
	frames: number;
	heard: Heard[];
	/** which take this is, in order */
	n: number;
	paused: boolean;
	stray: boolean;
	/** the word it should begin with, if it goes on from the take before, or if the reader was pointed there */
	from?: number;
	least?: Least;
	/** how far the sound was behind the clock when it began */
	lag: number;
	over: boolean;
}

export class Listener {
	#to: Listening;
	#text: Text = { words: [], swaps: [], page: [] };
	#follower = new Follower([], []);
	#turn = 0;
	#textTurn = 0;
	#take: Open | null = null;
	/** what arrives while one take gives way to the next */
	#held: Float32Array[] = [];
	#busy: Promise<unknown> = Promise.resolve();
	#judging: Promise<unknown> = Promise.resolve();
	#stopped = false;
	#late = false;
	/** takes that are over and not judged yet */
	#due = 0;
	#lags: number[] = [];
	#takes = 0;
	/** the last take each word was said in */
	#saidIn = new Map<number, number>();

	constructor(to: Listening) {
		this.#to = to;
	}
	/** Follows another text, from word pos. from: see seek. */
	text(text: Text, pos: number, turn: number, from?: number) {
		this.#text = { words: [...text.words], swaps: [...text.swaps], page: [...text.page] };
		this.#follower = new Follower(text.words, text.swaps);
		this.#textTurn = turn;
		this.seek(pos, turn, from);
	}
	more(text: Text) {
		const at = this.#text.words.length;
		this.#text.words.push(...text.words);
		this.#text.page.push(...text.page);
		this.#text.swaps.push(...text.swaps.map((s) => ({ ...s, i: s.i + at })));
		this.#follower.extend(text.words, text.swaps);
	}
	/** The reader has stopped, all they said has been judged, and nothing more has been heard. */
	get rested(): boolean {
		return !this.#due && !!this.#take && !this.#take.over && !this.#take.heard.length;
	}
	/** The reader was corrected on these words, and may say them again or go on. */
	recall(spans: [from: number, to: number][]) {
		this.#follower.recall(spans);
		// what they said meanwhile was not listened to: that a few words were not heard is no slip
		if (this.#take) this.#take.least = 'ayah';
	}
	/**
	 * The reader moved on by hand, or was sent back: what was being said no longer counts. from: the word they are to go on from; if they
	 * pass over a part of the text after it, they are told. Without it they may begin wherever they like.
	 */
	seek(pos: number, turn: number, from?: number) {
		this.#turn = turn;
		this.#follower.seek(pos, 0);
		this.#saidIn.clear();
		const old = this.#take;
		this.#next(
			async () => {
				if (old && !old.over) await this.#drop(old);
				return [];
			},
			{ from },
		);
	}
	/** lag: how far the sound is behind the clock, in ms */
	push(x: Float32Array, lag = 0) {
		if (this.#stopped) return;
		this.#lags = [...this.#lags.slice(-4), lag];
		const take = this.#take;
		if (!take || take.over) {
			this.#held.push(x);
			return;
		}
		if (Number.isNaN(take.lag)) take.lag = lag;
		this.#feed(take, x);
		const behind = take.samples / this.#to.rate - (take.frames * FRAME) / 16000 > BEHIND;
		if (behind && !this.#late) this.#to.onLate();
		this.#late = behind;
	}
	/** Listening is over: what was said last is still looked at. */
	async stop() {
		this.#stopped = true;
		await this.#busy;
		const take = this.#take;
		this.#take = null;
		if (take && !take.over) {
			take.over = true;
			try {
				const h = await take.session.finish();
				const rest = h.get('log_probs');
				if (rest) this.#hear(take, this.#follower.push(rest.values.slice(take.frames * rest.classes)));
				this.#hear(take, this.#follower.end());
				take.stray = this.#follower.stray;
				this.#looker(take)(h, rest?.frames ?? 0);
			} catch (e) {
				console.warn('listen: the last take', e);
			}
		}
		await this.#judging;
	}

	/** The least of the last half second: a block may come late, but only lost sound stays behind. */
	#lag = () => (this.#lags.length ? Math.min(...this.#lags) : Number.NaN);
	#feed(take: Open, x: Float32Array) {
		take.audio.push(x);
		take.loudness.push(x);
		take.samples += x.length;
		take.session.push(x);
	}
	async #drop(take: Open) {
		take.over = true;
		await take.session.cancel().catch(() => {});
	}
	/** Ends the take that is open, as `end` says, then opens the next with the audio `end` leaves for it. */
	#next(end: () => Promise<Float32Array[]>, pointed?: { from?: number }) {
		this.#busy = this.#busy.then(async () => {
			try {
				const rest = await end();
				if (this.#stopped) return;
				if (this.#take && !this.#take.over) await this.#drop(this.#take);
				const last = this.#take;
				if (!pointed) this.#follower.again(0);
				let [from, least]: [number | undefined, Least | undefined] = [pointed?.from, 'part'];
				if (!pointed && last)
					[from, least] = last.heard.length
						? [this.#follower.pos, undefined]
						: [last.from, last.least ?? 'part'];
				const take: Open = {
					session: this.#to.open(),
					audio: [],
					loudness: new Loudness(this.#to.rate),
					samples: 0,
					frames: 0,
					heard: [],
					n: ++this.#takes,
					paused: false,
					stray: false,
					from,
					least,
					lag: this.#lag(),
					over: false,
				};
				this.#take = take;
				for (const x of [...rest, ...this.#held.splice(0)]) this.#feed(take, x);
				void this.#read(take);
			} catch (e) {
				this.#to.onError(e);
			}
		});
	}
	async #read(take: Open) {
		try {
			for await (const { heads } of take.session.chunks) {
				if (take.over) continue;
				const h = heads.get('log_probs');
				if (!h) continue;
				take.frames += h.frames;
				this.#hear(take, this.#follower.push(h.values));
				if (!this.#stopped) this.#end(take);
			}
		} catch (e) {
			if (!take.over) this.#to.onError(e);
		}
	}
	#hear(take: Open, heard: Heard[]) {
		if (!heard.length) return;
		take.heard.push(...heard);
		for (const h of heard) if (h.type === 'word') this.#saidIn.set(h.i, take.n);
		const events = heard.flatMap((h): Event[] => (h.type === 'word' ? [{ type: 'word', i: h.i }] : []));
		if (events.length) this.#to.onHeard(events, this.#turn);
		const last = heard.at(-1)!;
		this.#to.onPlace?.(last.i + (last.type === 'swap' ? last.n - 1 : 0), this.#turn);
	}
	/** Has the reader stopped at the end of an ayah, or paused inside one? Then the take ends. */
	#end(take: Open) {
		const perFrame = this.#to.rate / 25;
		if (!take.heard.length) {
			if (take.frames < IDLE) return;
			this.#next(async () => {
				await this.#drop(take);
				return [since(take.audio, take.samples - 2 * this.#to.rate)];
			});
			return;
		}
		const heardTo = Math.min(take.samples, take.frames * perFrame);
		const stop = () => {
			const last = take.heard.at(-1)!;
			const next = last.i + (last.type === 'swap' ? last.n : 1);
			const whole = this.#text.words[next]?.a ?? true;
			const from = (last.t1 - 2) * perFrame;
			return { whole, at: take.loudness.silence(from, heardTo, whole ? QUIET : PAUSE) };
		};
		let { whole, at: quiet } = stop();
		if (quiet !== null && !whole) {
			const n = take.heard.length;
			this.#hear(take, this.#follower.settle(Math.floor(quiet / perFrame) + SETTLED));
			if (this.#follower.unsure)
				quiet = null; // where they are is not clear yet
			else if (take.heard.length > n) ({ whole, at: quiet } = stop());
		}
		const said = take.heard.at(-1)!.t1;
		if (quiet === null && whole && take.frames >= FULL) {
			// too noisy to hear a silence, but nothing more of the text has been said since the ayah ended
			const f = this.#follower;
			if (!f.unsure && !f.stray && take.frames - said >= QUIET * 25) quiet = said * perFrame;
		}
		if (quiet === null && take.frames < LONG) return;
		// cut off: between two words, so that neither take has half of one
		const at = quiet ?? Math.max(said * perFrame, heardTo - BACK * this.#to.rate);
		take.over = true;
		take.paused = quiet !== null;
		take.stray = this.#follower.stray;
		const look = this.#looker(take);
		this.#due++;
		this.#next(async () => {
			try {
				const h = await take.session.finish().catch(async (e) => {
					await take.session.cancel().catch(() => {}); // or the SDK would not open another
					throw e;
				});
				look(h, Math.ceil((at + (take.paused ? 0.25 : 0) * this.#to.rate) / perFrame));
			} finally {
				void this.#judging.then(() => this.#due--);
			}
			return [since(take.audio, Math.round(at + (take.paused ? 0.1 : 0) * this.#to.rate))];
		});
	}
	/** Tells the SDK which ayat were recited, so that it need not search for them. */
	#report(take: Open, page: Expected[]) {
		const ks = take.heard.map((h) => page[h.i].k.split(':').map(Number));
		if (!ks.length || ks.some(([s]) => s !== ks[0][0])) return;
		const as = ks.map(([, a]) => a);
		take.session.reportRecited(ks[0][0], Math.min(...as), Math.max(...as));
	}
	/** Has the take judged, up to a frame, and passes on what is found: against the text as it is now, whatever comes after. */
	#looker(take: Open) {
		const text = this.#text;
		const turn = this.#textTurn;
		const under = this.#turn;
		const settled = () => {
			if (!take.heard.length) return;
			const reached = Math.max(...take.heard.map((x) => x.i + (x.type === 'swap' ? x.n : 1)));
			this.#judging = this.#judging.then(() => this.#to.onSettled?.(under, reached));
		};
		return (h: Outputs, to: number) => {
			this.#report(take, text.page);
			if (this.#lag() - take.lag > LOST) {
				this.#to.onLate();
				settled();
				return;
			}
			this.#look(take, h, to, text, turn);
			settled();
		};
	}
	#look(take: Open, h: Outputs, to: number, { page, words, swaps }: Text, turn: number) {
		const A = h.get('log_probs');
		const B = h.get('inter1_log_probs');
		if (!take.heard.length || !A || !B) return;
		const from = take.from === undefined ? Math.max(0, take.heard[0].t0 - LEAD) : 0;
		const cut = (x: Head): Head => {
			const end = Math.min(x.frames, to);
			return {
				frames: end - from,
				classes: x.classes,
				values: x.values.slice(from * x.classes, end * x.classes),
			};
		};
		const lo = Math.min(take.from ?? Infinity, ...take.heard.map((x) => x.i));
		const hi = Math.max(...take.heard.map((x) => x.i + (x.type === 'swap' ? x.n : 1)));
		const near = [...new Set(take.heard.flatMap((x) => (x.type === 'swap' ? [x.swap] : [])))];
		const heard = take.heard.map((x) => ({
			...x,
			i: x.i - lo,
			t0: x.t0 - from,
			t1: x.t1 - from,
			...(x.type === 'swap' ? { swap: near.indexOf(x.swap) } : {}),
		})) as Heard[];
		const part: Take = {
			heads: { log_probs: cut(A), inter1_log_probs: cut(B) },
			heard,
			words: words.slice(lo, hi + 1),
			swaps: near.map((n) => ({ ...swaps[n], i: swaps[n].i - lo })),
			from: take.from === undefined ? undefined : take.from - lo,
			least: take.least,
			paused: take.paused,
			stray: take.stray,
		};
		this.#judging = this.#judging.then(async () => {
			try {
				const found = await this.#to.judge(part);
				// said again in a later take, before this answer came: that take tells how it was
				const since = (i: number) => (this.#saidIn.get(i + lo) ?? 0) > take.n;
				const slips = found.filter((s) => {
					const n = s.type === 'sound' ? 1 : (s.n ?? 1);
					return !Array.from({ length: n }, (_, d) => since(s.i + d)).every(Boolean);
				});
				const events: Event[] = [];
				const known = new Set(heard.flatMap((x) => (x.type === 'word' ? [x.i] : [])));
				for (const s of found) {
					if (s.type === 'sound') continue;
					for (let d = 0; d < (s.n ?? 1); d++) known.add(s.i + d);
					if (slips.includes(s)) events.push({ ...s, i: s.i + lo });
				}
				// passed over while following, but the whole take says they were there
				const passed = (a: number, b: number) => {
					for (let i = a; i < b; i++)
						if (!known.has(i)) {
							known.add(i);
							events.push({ type: 'word', i: i + lo });
						}
				};
				heard.forEach((x, n) => {
					if (x.type === 'swap') passed(x.i, x.i + x.n);
					const y = heard[n - 1];
					const end = y ? y.i + (y.type === 'swap' ? y.n : 1) : (part.from ?? x.i);
					if (x.i <= end || (!n && part.least)) return;
					// a part of the text that is there only here and there was left as it is
					const some = isPart(part.words, end, x.i) && heard.some((y) => y.i >= end && y.i < x.i);
					if (!some) passed(end, x.i);
				});
				if (events.length)
					this.#to.onJudged(
						events.sort((a, b) => a.i - b.i),
						turn,
					);
				const sounds = slips.flatMap((s): Sound[] => {
					if (s.type !== 'sound') return [];
					const i = s.i + lo;
					let w = 0;
					while (!page[i - w].a && i - w > 0) w++;
					const { k, t } = page[i];
					return [{ k, w, cls: s.cls, was: s.was, heard: s.heard, t, units: s.units, at: s.at }];
				});
				if (sounds.length) this.#to.onSounds(sounds);
			} catch (e) {
				console.warn('listen: judge', e);
			}
		});
	}
}

/** The sound from this sample on. */
function since(xs: Float32Array[], from: number): Float32Array {
	const out = new Float32Array(Math.max(0, xs.reduce((n, x) => n + x.length, 0) - Math.max(0, from)));
	let end = out.length;
	for (let i = xs.length - 1; i >= 0 && end > 0; i--) {
		const x = xs[i].length > end ? xs[i].subarray(xs[i].length - end) : xs[i];
		end -= x.length;
		out.set(x, end);
	}
	return out;
}
/** How loud a take is, in steps of 20 ms, reckoned once as the sound arrives: it is asked for after every chunk of the model. */
export class Loudness {
	#hop: number;
	#rms = new Float32Array(1024);
	#n = 0;
	/** the step that is not full yet */
	#sum = 0;
	#in = 0;
	constructor(rate: number) {
		this.#hop = Math.round(rate / 50);
	}
	push(x: Float32Array) {
		for (const v of x) {
			this.#sum += v * v;
			if (++this.#in < this.#hop) continue;
			if (this.#n === this.#rms.length) {
				const more = new Float32Array(2 * this.#n);
				more.set(this.#rms);
				this.#rms = more;
			}
			this.#rms[this.#n++] = Math.sqrt(this.#sum / this.#hop);
			this.#sum = this.#in = 0;
		}
	}
	/** The sample where the first silence from `from` on begins, if it is long enough to be a stop. Only what comes before `to` counts. */
	silence(from: number, to: number, least = QUIET): number | null {
		const hop = this.#hop;
		const n = Math.min(this.#n, Math.floor(to / hop));
		const rms = this.#rms.subarray(0, n);
		const by = rms.slice().sort();
		const loud = by[Math.floor(n * 0.8)];
		const hush = Math.min(loud * 0.25, Math.max(loud * 0.1, by[Math.floor(n * 0.04)] * 2.2)); // allows for an echoing room
		for (let i = Math.max(0, Math.floor(from / hop)), run = 0; i < n; i++) {
			// one faint sound in the middle, a click or a breath drawn, does not make two silences of it
			const blip = run > 0 && rms[i] < hush * 2 && rms[i + 1] < hush;
			run = rms[i] < hush || blip || !loud ? run + 1 : 0;
			if (run >= least * 50) return (i - run + 1) * hop;
		}
		return null;
	}
}
