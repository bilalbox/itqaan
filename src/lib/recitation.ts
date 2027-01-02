// A recitation: what has been revealed, said and questioned since entering murajaʿah, and what that says about the words the
// reader knows. It draws nothing. Told of a change, paint.ts shows it; told that the reader moved on, the follower is pointed again.

import type { Marked } from '../listen/written.ts';
import type { AyahKey, WordId } from './types.ts';
import type { Mark, Weak } from './weak.svelte.ts';

/** What a slip is about. */
export type About = 'skip' | 'swap' | 'other' | 'passed' | 'vowel' | 'letter';
/** A slip that may have been heard, over one word or several in a row. */
export interface PossibleSlip {
	readonly k: AyahKey;
	/** its first and its last word */
	readonly from: number;
	readonly to: number;
	readonly about: About;
	/** a look-alike wording that was heard instead */
	readonly alt?: string;
	/** Where a part of the text was passed over: all its words. The slip itself is only over the first few, where it begins. */
	readonly part?: readonly Spot[];
	/** how it sounded, and how the ayah has it; heard is null for a letter that was not heard */
	readonly sound?: { heard: Marked | null; was: Marked };
}
/** of a part passed over, how many words are in question */
const OPENING = 3;
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
export const wordsOf = ({ k, from, to }: Pick<PossibleSlip, 'k' | 'from' | 'to'>): WordId[] =>
	range(from, to).map((w) => id(k, w));
/** what tells one possible slip from another */
export const slipId = ({ k, from }: Pick<PossibleSlip, 'k' | 'from'>): WordId => id(k, from);
/** One about whole words: a notice can be given of it. */
export type WordSlip = PossibleSlip & { about: 'skip' | 'swap' | 'other' | 'passed' };
/** One about a letter or a vowel. These are often wrong: they are no miss, and are shown only once the reciter has stopped. */
export type SoundSlip = PossibleSlip & { about: 'vowel' | 'letter' };
/** What a miss did to the weak words: nothing, something, or the very first mark. */
export type Missed = ReturnType<Weak['missed']>;
export interface Spot {
	k: AyahKey;
	w: number;
}
/** What was heard: a word, or words in a row that may not have been said as written (of one ayah). */
export type Report =
	({ type: 'word' } & Spot) | { type: 'slip'; about: WordSlip['about']; words: Spot[]; alt?: string };
export interface Heard {
	/** how many possible slips are new */
	slips: number;
	first: boolean;
	/** the new ones that are about whole words */
	asked: WordSlip[];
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

export interface Telling {
	/** What a page shows of these ayat may have changed. */
	changed(ks: Iterable<AyahKey>): void;
	/** The reader has revealed, hidden or moved on by hand: not told when words were heard. */
	moved(): void;
}

/** One recitation, from its beginning on. When it is over, and what comes of it, is for reciting.ts. */
export class Recitation {
	#shown = new Set<AyahKey>();
	#said = new Set<WordId>();
	/** the possible slips over whole words that are open, by each of their words */
	#open = new Map<WordId, WordSlip>();
	/** those over a letter or a vowel: kept apart, as nothing may come of them while the reader recites */
	#doubts = new Map<WordId, SoundSlip>();
	/** how each word was before it was questioned: restored if the reader says it was no slip */
	#before = new WeakMap<PossibleSlip, Map<WordId, { mark: Mark | undefined; tried: boolean }>>();
	/** missed in this attempt: a second peek at the same word does not count again */
	#tried = new Set<WordId>();
	/** open slips the reader has gone back to since they were told */
	#retried = new Set<WordId>();
	/** ayat recited from memory to their end, at least once */
	#recalled = new Map<AyahKey, Recalled>();
	/** ayat that are to be recited again: until then, reaching their end is not recalling them */
	#owed = new Set<AyahKey>();
	/** the words asked for, and those in question with the slip each is part of: unlike the above, hiding an ayah forgets none */
	#peeked = new Set<WordId>();
	#slipped = new Map<WordId, PossibleSlip>();
	/** when the ayah now being recited was begun */
	#since = 0;
	/** the words whose marks have already moved in this recitation */
	#counted = new Set<WordId>();
	#weak: Weak;
	#size: (k: AyahKey) => number;
	#tell: Telling;
	#now: () => number;

	constructor(
		weak: Weak,
		size: (k: AyahKey) => number,
		tell: Telling = { changed() {}, moved() {} },
		now = () => performance.now(),
	) {
		this.#weak = weak;
		this.#size = size;
		this.#tell = tell;
		this.#now = now;
		this.#since = now();
	}

	isShown = (k: AyahKey) => this.#shown.has(k);
	/** recited, in an ayah that may not be revealed yet */
	isSaid = (k: AyahKey, w: number) => this.#said.has(id(k, w));
	isHidden = (k: AyahKey, w: number) => !this.isShown(k) && !this.isSaid(k, w);
	/** Is there anything of it to hide: revealed, or recited or questioned in part? */
	isBegun = (k: AyahKey) =>
		this.isShown(k) ||
		Array.from({ length: this.#size(k) }, (_, w) => w).some((w) => this.isSaid(k, w) || !!this.slipAt(k, w));
	/** the open possible slip over whole words that this word is part of */
	slipAt = (k: AyahKey, w: number) => this.#open.get(id(k, w));
	/** the one over a letter or a vowel of this word */
	doubtAt = (k: AyahKey, w: number) => this.#doubts.get(id(k, w));
	/** Every one over a letter or a vowel, in mushaf order. */
	doubts = (): SoundSlip[] => [...this.#doubts.values()].sort((a, b) => before(a.k, b.k) || a.from - b.from);
	/** Every open possible slip over whole words, in mushaf order. */
	openSlips(): WordSlip[] {
		const each = new Map([...this.#open.values()].map((x) => [slipId(x), x]));
		return [...each.values()].sort((a, b) => before(a.k, b.k) || a.from - b.from);
	}

	/**
	 * Where the reader is to go on: the first word still hidden of a part that was passed over. Null once they have said it, taken it
	 * back or had it revealed.
	 */
	passed(): Spot | null {
		for (const { part } of this.openSlips()) {
			const at = part?.find((x) => this.isHidden(x.k, x.w));
			if (at) return at;
		}
		return null;
	}

	/** Was this ayah recited from memory to its end, and how is that known? Not if it was only revealed, or tapped straight through. */
	recalled = (k: AyahKey) => this.#recalled.get(k);
	/** the ayat that were, in mushaf order */
	allRecalled = (): AyahKey[] => [...this.#recalled.keys()].sort(before);
	misses(ks: Iterable<AyahKey>): Misses {
		const of = new Set(ks);
		const here = (x: WordId) => of.has(x.split('/')[0]);
		const slips = new Map([...this.#slipped].filter(([x]) => here(x)).map(([, s]) => [slipId(s), !!s.sound]));
		const sounds = [...slips.values()].filter(Boolean).length;
		return { peeks: [...this.#peeked].filter(here).length, words: slips.size - sounds, sounds };
	}

	/** The reader moved on: the next ayah is begun from now. */
	restart() {
		this.#since = this.#now();
		this.#tell.moved();
	}
	/** The reader reveals an ayah they have recited. It counts if there was time to say it, not when it was tapped straight through. */
	recited(k: AyahKey) {
		const n = this.#size(k);
		if (this.#now() - this.#since > n * 250) {
			if (n && !this.isShown(k) && !this.#recalled.has(k)) this.#recalled.set(k, 'hand');
			this.#weak.gotRight(
				k,
				Array.from({ length: n }, (_, w) => w),
				this.#counted,
			);
		}
		this.#shown.add(k);
		this.#tell.changed([k]);
		this.restart();
	}
	/** Shows ayat, which says nothing about whether they are known. */
	reveal(ks: AyahKey[]) {
		for (const k of ks) this.#shown.add(k);
		this.#tell.changed(ks);
		this.restart();
	}
	/** Hides ayat again: a new attempt at each. */
	hide(ks: AyahKey[]) {
		for (const k of ks) {
			this.#shown.delete(k);
			for (const kept of [this.#said, this.#open, this.#doubts, this.#tried, this.#retried])
				for (const x of kept.keys()) if (x.startsWith(`${k}/`)) kept.delete(x);
		}
		this.#tell.changed(ks);
		this.restart();
	}
	/** This attempt at these ayat does not count, however it ends: they are to be recited again. */
	owe(ks: Iterable<AyahKey>) {
		for (const k of ks) {
			this.#owed.add(k);
			this.#recalled.delete(k);
		}
	}
	/** The reader went back to say these words once more: a slip in them counts again, and one that is open is told again. */
	retry(words: Iterable<Spot>) {
		const ks = new Set<AyahKey>();
		for (const { k, w } of words) {
			const x = id(k, w);
			ks.add(k);
			this.#shown.delete(k);
			this.#said.delete(x);
			if (this.#open.has(x)) this.#retried.add(x);
			else this.#tried.delete(x);
		}
		this.#tell.changed(ks);
	}
	/** They are begun again, and this attempt counts. What was missed before stays so, and a possible slip until it is said right. */
	again(ks: AyahKey[]) {
		for (const k of ks) {
			this.#owed.delete(k);
			this.#recalled.delete(k);
			this.#shown.delete(k);
			for (const kept of [this.#said, this.#tried])
				for (const x of kept) if (x.startsWith(`${k}/`)) kept.delete(x);
		}
		this.#tell.changed(ks);
	}
	hideFrom(k: AyahKey) {
		this.hide([...this.#shown].filter((x) => before(x, k) >= 0));
	}

	/** A word was asked to be shown: a miss. */
	peek(k: AyahKey, w: number): Missed {
		this.#peeked.add(id(k, w));
		const what = this.#miss(k, [w]);
		this.#tell.changed([k]);
		return what;
	}
	#miss(k: AyahKey, ws: number[]): Missed {
		const fresh = ws.filter((w) => !this.#tried.has(id(k, w)));
		for (const w of fresh) this.#tried.add(id(k, w));
		return this.#weak.missed(k, fresh, this.#counted);
	}
	#question(slip: WordSlip) {
		const words = wordsOf(slip);
		this.#before.set(
			slip,
			new Map(words.map((x) => [x, { mark: this.#weak.get(x), tried: this.#tried.has(x) }])),
		);
		for (const x of words) {
			this.#open.set(x, slip);
			this.#doubts.delete(x);
			this.#slipped.set(x, slip);
		}
	}

	/** What was heard. An ayah whose every word has been is revealed. */
	heard(reports: Report[]): Heard {
		const out: Heard = { slips: 0, first: false, asked: [], right: [] };
		const touched = new Set<AyahKey>();
		for (const r of reports) {
			if (r.type === 'word') {
				const x = id(r.k, r.w);
				touched.add(r.k);
				this.#retried.delete(x);
				if (this.#doubts.delete(x)) this.#slipped.delete(x); // said again: only the last time counts
				if (this.#open.delete(x)) {
					out.right.push(x); // went back and said it right: the line goes, the shading stays
					this.#slipped.delete(x);
				} else if (this.isHidden(r.k, r.w)) this.#weak.gotRight(r.k, [r.w], this.#counted);
				this.#said.add(x);
				continue;
			}
			if (r.about === 'passed') {
				const slip = this.#pass(r.words, out);
				if (slip) {
					touched.add(slip.k);
					out.asked.push(slip);
				}
				continue;
			}
			// already asked about: a repeat proves nothing, unless they have gone back since to say it
			const asked = this.slipAt(r.words[0].k, r.words[0].w);
			if (asked && r.words.some((s) => this.#retried.delete(id(s.k, s.w)))) {
				out.asked.push(asked);
				continue;
			}
			// already out: neither does that; but a word taken to have been said may turn out to have been another
			if (r.words.every((s) => this.slipAt(s.k, s.w) || (r.about !== 'other' && !this.isHidden(s.k, s.w))))
				continue;
			const [{ k, w: from }] = r.words;
			const slip: WordSlip = { k, from, to: from + r.words.length - 1, about: r.about, alt: r.alt };
			touched.add(k);
			this.#question(slip); // still hidden: the reader may yet remember it
			const what = this.#miss(k, range(slip.from, slip.to));
			out.slips++;
			out.asked.push(slip);
			out.first ||= what === 'first';
		}
		for (const k of touched) this.#settle(k);
		this.#tell.changed(touched);
		return out;
	}
	/** A part of the text was passed over. Only where it begins is in question: the reader is to say the rest yet. */
	#pass(words: Spot[], out: Heard): WordSlip | null {
		const first = words.find((s) => this.isHidden(s.k, s.w));
		if (!first) return null;
		// passed over once more: told again, and no further miss
		const known = this.openSlips().find((x) => x.part?.some((s) => s.k === first.k && s.w === first.w));
		if (known) return known;
		const { k, w: from } = first;
		const here = words.filter((s) => s.k === k && s.w >= from && s.w < from + OPENING);
		const slip: WordSlip = { k, from, to: here.at(-1)!.w, about: 'passed', part: words };
		this.#question(slip);
		const what = this.#miss(k, range(slip.from, slip.to));
		out.slips++;
		out.first ||= what === 'first';
		return slip;
	}
	/** Once the end of an ayah is reached its marked gaps are shown; once all its words are, it is revealed. */
	#settle(k: AyahKey) {
		const ws = Array.from({ length: this.#size(k) }, (_, w) => w);
		if (!ws.length) return;
		const out = (w: number) => this.isSaid(k, w) || !!this.slipAt(k, w);
		const end = ws.length - 1;
		// not where a part was passed over that is still to be said
		const due = (slip: PossibleSlip) =>
			!!slip.part &&
			(this.slipAt(k, end) === slip ||
				slip.part.some((s) => s.k === k && this.isHidden(k, s.w) && this.slipAt(k, s.w) !== slip));
		if (out(end))
			for (const w of ws) {
				const slip = this.slipAt(k, w);
				if (slip && !due(slip)) this.#said.add(id(k, w));
			}
		if (!ws.every((w) => this.isSaid(k, w))) return;
		if (!this.isShown(k) && !this.#owed.has(k)) this.#recalled.set(k, 'heard'); // said over a revealed ayah, it may have been read
		this.#shown.add(k);
	}
	/** A marked gap was tapped: its words are shown, and the question stays. */
	uncover(k: AyahKey, w: number) {
		const slip = this.slipAt(k, w);
		if (slip) for (const x of wordsOf(slip)) this.#said.add(x);
		this.#settle(k);
		this.#tell.changed([k]);
	}
	/** Letters and vowels that sounded otherwise, in words already said: known once the ayah is over. They mark no word as weak. */
	doubted(k: AyahKey, words: { word: number; heard: Marked | null; was: Marked }[]) {
		for (const { word: w, heard, was } of words) {
			const x = id(k, w);
			if (this.isHidden(k, w) || this.#open.has(x) || this.#doubts.has(x)) continue;
			const slip: SoundSlip = { k, from: w, to: w, about: heard ? 'vowel' : 'letter', sound: { heard, was } };
			this.#doubts.set(x, slip);
			this.#slipped.set(x, slip);
		}
		this.#tell.changed([k]);
	}
	/** "I said it right": as if it was never marked */
	takeBack(slip: PossibleSlip) {
		const x = slipId(slip);
		if (this.#doubts.get(x) === slip) {
			this.#doubts.delete(x);
			this.#slipped.delete(x);
			this.#tell.changed([slip.k]);
			return;
		}
		const was = new Map<WordId, Mark | undefined>();
		for (const [x, { mark, tried }] of this.#before.get(slip) ?? []) {
			this.#open.delete(x);
			this.#slipped.delete(x);
			this.#said.add(x);
			if (tried) continue;
			was.set(x, mark);
			this.#tried.delete(x);
		}
		this.#weak.restore(was);
		for (const s of slip.part ?? []) this.#said.add(id(s.k, s.w));
		const ks = new Set([slip.k, ...(slip.part ?? []).map((s) => s.k)]);
		if (slip.part) for (const k of ks) this.#settle(k);
		this.#tell.changed(ks);
		if (slip.part) this.restart(); // they are followed from after it again
	}
}
