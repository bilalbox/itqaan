// A recitation: what has been revealed, said and questioned since entering murajaʿah, and what that says about the words the
// reader knows. It draws nothing. Told of a change, paint.ts shows it; told that the reader moved on, the follower is pointed again.

import type { Marked } from '../listen/written.ts';
import { ayahSize } from './data.ts';
import type { AyahKey, WordId } from './types.ts';
import { type Mark, type Weak, weak } from './weak.svelte.ts';

/** A slip that may have been heard, and what to restore if the reader says it was not one. */
export interface Check {
	/** a look-alike wording that was heard instead */
	alt?: string;
	/** how it sounded, and how the ayah has it; heard is null for a letter that was not heard */
	sound?: { heard: Marked | null; was: Marked };
	prev: { id: WordId; mark: Mark | undefined; tried: boolean }[];
}
/** What a slip is about. */
export type About = 'skip' | 'swap' | 'vowel' | 'letter';
export const about = (c: Check): About =>
	c.sound ? (c.sound.heard ? 'vowel' : 'letter') : c.alt ? 'swap' : 'skip';
/** What a miss did to the weak words: nothing, something, or the very first mark. */
export type Missed = ReturnType<Weak['missed']>;
export interface Spot {
	k: AyahKey;
	w: number;
}
/** What was heard: a word, or words that may not have been said as written (of one ayah). */
export type Report = ({ type: 'word' } & Spot) | { type: 'slip'; words: Spot[]; alt?: string };
export interface Heard {
	/** how many possible slips are new */
	slips: number;
	first: boolean;
	/** the new ones that are about whole words */
	asked: { about: 'skip' | 'swap'; words: WordId[] }[];
	/** words that were questioned, and have now been said right */
	right: WordId[];
}

/** How an ayah was found to be known: by listening, or by the reader who revealed it once they had said it. */
export type Recalled = 'heard' | 'hand';
/** What was missed in some ayat over the whole recitation, however often they were hidden and tried again. */
export interface Misses {
	/** words the reader asked to see or hear */
	peeks: number;
	/** possible slips over whole words, not put right or taken back */
	words: number;
	/** the same over a letter or a vowel */
	sounds: number;
}

/** sorts ayat as the mushaf does */
export function before(a: AyahKey, b: AyahKey): number {
	const [s, x] = a.split(':').map(Number);
	const [q, y] = b.split(':').map(Number);
	return s - q || x - y;
}

const id = (k: AyahKey, w: number): WordId => `${k}/${w}`;

export class Recitation {
	#shown = new Set<AyahKey>();
	#said = new Set<WordId>();
	#checks = new Map<WordId, Check>();
	/** missed in this attempt: a second peek at the same word does not count again */
	#tried = new Set<WordId>();
	/** ayat recited from memory to their end, at least once */
	#recalled = new Map<AyahKey, Recalled>();
	/** the words asked for, and those in question with the slip each is part of: unlike the above, hiding an ayah forgets none */
	#peeked = new Set<WordId>();
	#slipped = new Map<WordId, { slip: WordId; sound: boolean }>();
	/** when the ayah now being recited was begun */
	#since = 0;
	#changes = new Set<(ks?: Iterable<AyahKey>) => void>();
	#moves = new Set<() => void>();
	#overs = new Set<() => void>();
	#weak: Weak;
	#size: (k: AyahKey) => number;
	#now: () => number;

	constructor(weak: Weak, size: (k: AyahKey) => number, now = () => performance.now()) {
		this.#weak = weak;
		this.#size = size;
		this.#now = now;
	}

	/** Told when what a page shows may have changed: in these ayat, or anywhere if none are named. */
	onChange(f: (ks?: Iterable<AyahKey>) => void) {
		this.#changes.add(f);
	}
	/** Told when the reader has revealed, hidden or moved on by hand: not when words were heard. */
	onMove(f: () => void) {
		this.#moves.add(f);
	}
	/** Told when a recitation is over, just before it is forgotten. */
	onOver(f: () => void) {
		this.#overs.add(f);
	}
	#changed(ks?: Iterable<AyahKey>) {
		for (const f of this.#changes) f(ks);
	}
	#moved() {
		for (const f of this.#moves) f();
	}

	isShown = (k: AyahKey) => this.#shown.has(k);
	/** recited, in an ayah that may not be revealed yet */
	isSaid = (k: AyahKey, w: number) => this.#said.has(id(k, w));
	isHidden = (k: AyahKey, w: number) => !this.isShown(k) && !this.isSaid(k, w);
	check = (k: AyahKey, w: number) => this.#checks.get(id(k, w));
	/** Every open possible slip once (multi-word swaps grouped by their first word), in mushaf order. */
	openChecks(): { k: AyahKey; w: number; check: Check }[] {
		const seen = new Set<WordId>();
		const out: { k: AyahKey; w: number; check: Check }[] = [];
		for (const check of this.#checks.values()) {
			const first = check.prev[0].id;
			if (seen.has(first)) continue;
			seen.add(first);
			const [k, ws] = first.split('/');
			out.push({ k, w: Number(ws), check });
		}
		return out.sort((a, b) => before(a.k, b.k) || a.w - b.w);
	}

	/** Was this ayah recited from memory to its end, and how is that known? Not if it was only revealed, or tapped straight through. */
	recalled = (k: AyahKey) => this.#recalled.get(k);
	/** the ayat that were, in mushaf order */
	allRecalled = (): AyahKey[] => [...this.#recalled.keys()].sort(before);
	misses(ks: Iterable<AyahKey>): Misses {
		const of = new Set(ks);
		const here = (x: WordId) => of.has(x.split('/')[0]);
		const slips = new Map([...this.#slipped].filter(([x]) => here(x)).map(([, s]) => [s.slip, s.sound]));
		const sounds = [...slips.values()].filter(Boolean).length;
		return { peeks: [...this.#peeked].filter(here).length, words: slips.size - sounds, sounds };
	}

	/** Forgets everything, on entering or leaving. */
	begin() {
		for (const f of this.#overs) f();
		this.#recalled.clear();
		this.#peeked.clear();
		this.#slipped.clear();
		this.#shown.clear();
		this.#said.clear();
		this.#checks.clear();
		this.#tried.clear();
		this.#since = this.#now();
		this.#weak.newSession();
		this.#changed();
	}
	/** The reader moved on: the next ayah is begun from now. */
	restart() {
		this.#since = this.#now();
		this.#moved();
	}
	/** The reader reveals an ayah they have recited. It counts if there was time to say it, not when it was tapped straight through. */
	recited(k: AyahKey) {
		const n = this.#size(k);
		if (this.#now() - this.#since > n * 250) {
			if (n && !this.isShown(k) && !this.#recalled.has(k)) this.#recalled.set(k, 'hand');
			this.#weak.gotRight(
				k,
				Array.from({ length: n }, (_, w) => w),
			);
		}
		this.#shown.add(k);
		this.#changed([k]);
		this.restart();
	}
	/** Shows ayat, which says nothing about whether they are known. */
	reveal(ks: AyahKey[]) {
		for (const k of ks) this.#shown.add(k);
		this.#changed(ks);
		this.restart();
	}
	/** Hides ayat again: a new attempt at each. */
	hide(ks: AyahKey[]) {
		for (const k of ks) {
			this.#shown.delete(k);
			for (const kept of [this.#said, this.#checks, this.#tried])
				for (const x of kept.keys()) if (x.startsWith(`${k}/`)) kept.delete(x);
		}
		this.#changed(ks);
		this.restart();
	}
	hideFrom(k: AyahKey) {
		this.hide([...this.#shown].filter((x) => before(x, k) >= 0));
	}

	/** A word was asked to be shown: a miss. */
	peek(k: AyahKey, w: number): Missed {
		this.#peeked.add(id(k, w));
		const what = this.#miss(k, [w]);
		this.#changed([k]);
		return what;
	}
	#miss(k: AyahKey, ws: number[]): Missed {
		const fresh = ws.filter((w) => !this.#tried.has(id(k, w)));
		for (const w of fresh) this.#tried.add(id(k, w));
		return this.#weak.missed(k, fresh);
	}
	#question(spot: Spot, more: Omit<Check, 'prev'>, prev?: Check['prev']) {
		const x = id(spot.k, spot.w);
		const check = { ...more, prev: prev ?? [this.#asItWas(x)] };
		this.#checks.set(x, check);
		this.#slipped.set(x, { slip: check.prev[0].id, sound: !!check.sound });
	}
	#asItWas = (x: WordId) => ({ id: x, mark: this.#weak.get(x), tried: this.#tried.has(x) });

	/** What was heard. An ayah whose every word has been is revealed. */
	heard(reports: Report[]): Heard {
		const out: Heard = { slips: 0, first: false, asked: [], right: [] };
		const touched = new Set<AyahKey>();
		for (const r of reports) {
			if (r.type === 'word') {
				const x = id(r.k, r.w);
				touched.add(r.k);
				if (this.#checks.delete(x)) {
					out.right.push(x); // went back and said it right: the line goes, the shading stays
					this.#slipped.delete(x);
				} else if (this.isHidden(r.k, r.w)) this.#weak.gotRight(r.k, [r.w]);
				this.#said.add(x);
				continue;
			}
			// already out, or already asked about: a repeat proves nothing
			if (r.words.every((s) => !this.isHidden(s.k, s.w) || this.check(s.k, s.w))) continue;
			const prev = r.words.map((s) => this.#asItWas(id(s.k, s.w)));
			for (const s of r.words) {
				touched.add(s.k);
				this.#question(s, { alt: r.alt }, prev); // still hidden: the reader may yet remember it
			}
			const what = this.#miss(
				r.words[0].k,
				r.words.map((s) => s.w),
			);
			out.slips++;
			out.asked.push({ about: r.alt ? 'swap' : 'skip', words: r.words.map((s) => id(s.k, s.w)) });
			out.first ||= what === 'first';
		}
		for (const k of touched) this.#settle(k);
		this.#changed(touched);
		return out;
	}
	/** Once the end of an ayah is reached its marked gaps are shown; once all its words are, it is revealed. */
	#settle(k: AyahKey) {
		const ws = Array.from({ length: this.#size(k) }, (_, w) => w);
		if (!ws.length) return;
		const out = (w: number) => this.isSaid(k, w) || !!this.check(k, w);
		if (out(ws.length - 1)) for (const w of ws) if (this.check(k, w)) this.#said.add(id(k, w));
		if (!ws.every((w) => this.isSaid(k, w))) return;
		if (!this.isShown(k)) this.#recalled.set(k, 'heard'); // said over a revealed ayah, it may have been read
		this.#shown.add(k);
	}
	/** A marked gap was tapped: its words are shown, and the question stays. */
	uncover(k: AyahKey, w: number) {
		for (const x of this.check(k, w)?.prev ?? []) this.#said.add(x.id);
		this.#settle(k);
		this.#changed([k]);
	}
	/** Letters and vowels that sounded otherwise, in words already said: known once the ayah is over. */
	doubted(k: AyahKey, words: { word: number; heard: Marked | null; was: Marked }[]): Heard {
		const fresh = words.filter((x) => !this.isHidden(k, x.word) && !this.check(k, x.word));
		if (!fresh.length) return { slips: 0, first: false, asked: [], right: [] };
		for (const x of fresh) if (!this.check(k, x.word)) this.#question({ k, w: x.word }, { sound: x });
		const what = this.#miss(
			k,
			fresh.map((x) => x.word),
		);
		this.#changed([k]);
		return { slips: fresh.length, first: what === 'first', asked: [], right: [] };
	}
	/** "I said it right": as if it was never marked */
	takeBack(check: Check) {
		const was = new Map<WordId, Mark | undefined>();
		for (const { id: x, mark, tried } of check.prev) {
			this.#checks.delete(x);
			this.#slipped.delete(x);
			this.#said.add(x);
			if (tried) continue;
			was.set(x, mark);
			this.#tried.delete(x);
		}
		this.#weak.restore(was);
		this.#changed(new Set(check.prev.map((x) => x.id.split('/')[0])));
	}
}

export const recitation = new Recitation(weak, ayahSize);
