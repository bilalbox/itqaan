// Voice mode activity rules: the script of a chosen stretch across its pages, the reader's place in it, Prompt me, Back, Ask me
// openings, when the stretch is finished, and the open possible slips for the end list. No DOM or audio hardware here.
import { AHEAD } from '../listen/follower.ts';
import type { Event } from '../listen/listener.ts';
import type { Marked } from '../listen/written.ts';
import { mushafIndex, pageOfAyah } from './data.ts';
import { Passage, type Text } from './passage.ts';
import { openingEnd, type Span } from './qaris.ts';
import { pagesIn } from './range.ts';
import { type PossibleSlip, type Recitation, type Heard as Slips, type Spot, wordsOf } from './recitation.ts';
import type { AyahKey, MushafIndex, PageData, WordId } from './types.ts';

export interface Place {
	k: AyahKey;
	/** next word expected in k (0 at the start of k; may equal ayah length once k is finished) */
	w: number;
	/** index of k in the current stretch */
	ayahIndex: number;
}
export interface Aimed {
	text: Text;
	/** the word to follow from */
	pos: number;
	/** what the qari opens an Ask me question with */
	opening?: Span;
	/** the opening is the whole question */
	doneImmediately: boolean;
}
export interface PromptSpan extends Span {
	/** the same words in the script, both counted */
	script: [from: number, to: number];
}
/** a possible slip, with its words as the page has them */
export interface OpenSlip {
	slip: PossibleSlip;
	text: string;
}

/** what the end list shows: possible slips over whole words, and those over letters and vowels */
export interface EndList {
	openSlips(): OpenSlip[];
	doubts(): OpenSlip[];
}
const worded = (slips: PossibleSlip[], text: ReadonlyMap<WordId, string>): OpenSlip[] =>
	slips.map((slip) => ({
		slip,
		text: wordsOf(slip)
			.map((x) => text.get(x) ?? '')
			.join(' '),
	}));
/** The end list of a recitation in murājaʿah, once all of it has been judged. Null when there is nothing to look at. */
export async function endListOf(
	r: Pick<Recitation, 'openSlips' | 'doubts'>,
	page: (k: AyahKey) => Promise<PageData>,
): Promise<EndList | null> {
	const ks = new Set([...r.openSlips(), ...r.doubts()].map((x) => x.k));
	if (!ks.size) return null;
	const text = new Map<WordId, string>();
	for (const k of ks) (await page(k)).v[k].w.forEach((w, i) => void text.set(`${k}/${i}`, w.t));
	return { openSlips: () => worded(r.openSlips(), text), doubts: () => worded(r.doubts(), text) };
}

const NONE: Slips = { slips: 0, first: false, asked: [], right: [] };

export class Sitting implements EndList {
	#recitation: Recitation;
	#index: () => MushafIndex;
	#passage: Passage;

	#stretch: AyahKey[] = [];
	#pages: number[] = [];
	/** how many of the pages have been read */
	#read = 0;
	#aimed = 0; // only the latest aim counts
	#reading = false;
	/** kept over the whole sitting: the end list names words of every question */
	#wordText = new Map<WordId, string>();
	#sizes = new Map<AyahKey, number>();

	/** script index of the first word that is the reader's: those before it are the qari's opening */
	#start = 0;
	/** script index of the next expected word */
	#cursor = 0;
	#heardAny = false;
	/** a page on which the reader asked for a prompt is recited again, from its top */
	repeats = false;
	/** that page. There is only ever one: nobody gets past it, and whoever goes back before it comes to its top again. */
	#again: number | null = null;
	/** the last word of a part that was passed over: what comes after it was said before it */
	#missed: Spot | null = null;

	constructor(page: (p: number) => Promise<PageData>, recitation: Recitation, index?: MushafIndex) {
		this.#recitation = recitation;
		this.#passage = new Passage(page, recitation);
		this.#index = () => index ?? mushafIndex();
	}

	get heardAny(): boolean {
		return this.#heardAny;
	}
	/** Current ayah and next expected word within the stretch. */
	get place(): Place {
		const it = this.#passage.items[this.#cursor];
		if (it) return { k: it.k, w: it.w, ayahIndex: this.#stretch.indexOf(it.k) };
		const last = this.#passage.items.at(-1);
		if (!last) return { k: this.#stretch[0] ?? '1:1', w: 0, ayahIndex: 0 };
		return { k: last.k, w: last.w + 1, ayahIndex: this.#stretch.indexOf(last.k) };
	}

	async #pagesOf(ps: number[], stretch: readonly AyahKey[]) {
		const wanted = new Set(stretch);
		const x = await this.#passage.read(ps, (k) => wanted.has(k));
		x.items.forEach(({ k, w }, i) => {
			this.#wordText.set(`${k}/${w}`, x.words[i].t);
			this.#sizes.set(k, w + 1);
		});
		return x;
	}

	/**
	 * Takes a stretch: the whole range to recite, or one question. at: where in it to go on from, instead of its start. The script
	 * begins a page before that, and reaches at least as far ahead as the follower does.
	 */
	async aim(
		stretch: readonly AyahKey[],
		{ ask = false, at }: { ask?: boolean; at?: Spot } = {},
	): Promise<Aimed | null> {
		const mine = ++this.#aimed;
		const pages = pagesIn(stretch, this.#index());
		const from = at ? Math.max(0, pages.indexOf(pageOfAyah(at.k, this.#index())) - 1) : 0;
		let read = from;
		const all: Awaited<ReturnType<Passage['read']>> = { items: [], words: [], swaps: [] };
		let cursor = 0;
		while (read < pages.length && (read < from + 2 || all.items.length - cursor < AHEAD)) {
			const x = await this.#pagesOf([pages[read++]], stretch);
			if (mine !== this.#aimed) return null;
			all.swaps.push(...x.swaps.map((s) => ({ ...s, i: s.i + all.words.length })));
			all.items.push(...x.items);
			all.words.push(...x.words);
			// the word after the last one of its ayah is the first of the next
			if (at)
				cursor =
					all.items.findLastIndex((i) => i.k === at.k && i.w < at.w) + 1 ||
					all.items.findIndex((i) => i.k === at.k);
			if (cursor < 0) cursor = 0;
		}

		this.#stretch = [...stretch];
		this.#pages = pages;
		this.#read = read;
		this.#reading = false;
		if (!at) this.#missed = null;
		this.#passage.items = all.items;

		let opening: Span | undefined;
		if (ask && all.items[0]?.k === stretch[0]) {
			const first = all.words.filter((x) => x.k === stretch[0]).map((x) => x.t);
			opening = { k: stretch[0], from: 0, to: openingEnd(first) };
		}
		this.#start = opening ? opening.to + 1 : 0;
		this.#cursor = Math.max(this.#start, cursor);
		return {
			text: { words: all.words, swaps: all.swaps },
			pos: this.#cursor,
			opening,
			doneImmediately: !!opening && stretch.length === 1 && this.#start >= all.items.length,
		};
	}

	get #allRead(): boolean {
		return this.#read >= this.#pages.length;
	}
	/** Reads the next page of the stretch. Null if nothing is left, or it is being read already. */
	async more(): Promise<Text | null> {
		if (this.#reading || this.#allRead) return null;
		this.#reading = true;
		const mine = this.#aimed;
		try {
			const x = await this.#pagesOf([this.#pages[this.#read]], this.#stretch);
			if (mine !== this.#aimed) return null;
			this.#read++;
			this.#passage.items.push(...x.items);
			return { words: x.words, swaps: x.swaps };
		} finally {
			if (mine === this.#aimed) this.#reading = false;
		}
	}

	/** where a word stands in the script, or -1 */
	find = (k: AyahKey, w: number) => this.#passage.find(k, w);

	/** script index after the last word that counts for now: what is said beyond a page that is to be recited again does not */
	get #end(): number {
		const { items } = this.#passage;
		return this.#again === null ? items.length : items.findLastIndex((x) => x.p === this.#again) + 1;
	}
	/** Only what is the reader's, and not of the opening. */
	#own = (events: Event[]) => events.filter((e) => e.i >= this.#start && e.i < this.#end);
	/** Words the follower places while the reader recites. needMore: the next page should be read. */
	heard(events: Event[]): Slips & { needMore: boolean; endedAyah: AyahKey | null } {
		const own = this.#own(events);
		const last = own.at(-1);
		if (!last) return { ...NONE, needMore: false, endedAyah: null };
		this.#heardAny = true;
		const { items } = this.#passage;
		const slips = this.#recitation.heard(this.#passage.reports(own));
		this.#cursor = Math.min(last.i + (last.type === 'swap' ? last.n : 1), items.length);
		const near = items.length - this.#cursor < AHEAD || items[last.i].p === items.at(-1)!.p;
		return { ...slips, needMore: near && !this.#allRead, endedAyah: this.#passage.ends(last.i) };
	}
	/** What a take turned out to hold once it was judged, in ayat that have been begun. */
	judged(events: Event[]): Slips {
		const own = this.#own(events).filter((e) => this.#passage.counts(e, this.#start));
		if (!own.length) return NONE;
		this.#heardAny = true;
		const out = this.#recitation.heard(this.#passage.reports(own));
		if (out.asked.some((x) => x.about === 'passed'))
			for (const e of own) if (e.type === 'skip' && e.n) this.#missed = this.#passage.items[e.i + e.n - 1];
		return out;
	}
	/**
	 * The reader has passed over a part of the stretch: they are to go on from there. said: how it begins, if the qari has just said
	 * that. at: where that is in the script, or -1; from: where they may go on at the latest.
	 */
	sendBack(said?: Span): { at: number; from: number } {
		const at = said ? this.find(said.k, said.from) : this.#passage.back();
		if (at >= 0) this.#cursor = at;
		if (!said) return { at, from: at };
		this.#recitation.uncover(said.k, said.from);
		return { at, from: this.find(said.k, said.to) + 1 };
	}
	/** the ayah that ends with this word of the script, if one does */
	ends = (i: number) => (this.#passage.items[i] ? this.#passage.ends(i) : null);
	/** Letters and vowels that sounded otherwise in a judged take. */
	sounds(xs: (Spot & { was: Marked; heard: Marked | null })[]) {
		const own = xs.filter((x) => this.find(x.k, x.w) >= this.#start);
		for (const [k, of] of Map.groupBy(own, (x) => x.k))
			this.#recitation.doubted(
				k,
				of.map(({ w, was, heard }) => ({ word: w, was, heard })),
			);
	}
	/** Is the stretch finished by a judged take that reached this far? Only the take with its last word finishes it. */
	finishedBy(reached: number): boolean {
		const { items } = this.#passage;
		if (!this.#allRead || this.#passage.back() >= 0) return false;
		if (reached >= items.length) return true;
		// the end was reached before, and they have been back for what was missing
		const said = (x: Spot, i: number) =>
			i < this.#start || !this.#recitation.isHidden(x.k, x.w) || !!this.#recitation.slipAt(x.k, x.w);
		return !!this.#missed && reached > this.find(this.#missed.k, this.#missed.w) && items.every(said);
	}

	/**
	 * Prompt me: the current word and the next two, or up to the end of the ayah. It counts as a miss. Null when there is nothing
	 * to say, or the page is over and about to be recited again.
	 */
	prompt(): PromptSpan | null {
		const { items } = this.#passage;
		if (!items.length || (this.repeats && this.#cursor >= this.#end)) return null;
		const at = Math.min(this.#cursor, items.length - 1);
		const { k, w } = items[at];
		const to = Math.min(w + 2, this.#sizes.get(k)! - 1);
		this.#recitation.peek(k, w);
		if (this.repeats) {
			this.#again = items[at].p;
			this.#recitation.owe(this.#ayatOn(this.#again));
		}
		return { k, from: w, to, script: [at, at + to - w] };
	}

	/** the ayat of the stretch on a page */
	#ayatOn = (p: number) => this.#stretch.filter((k) => pageOfAyah(k, this.#index()) === p);
	/** Is there a page that is to be recited again, once its end is reached? */
	get willRepeat(): boolean {
		return this.#again !== null;
	}
	/** Has a judged take that reached this far come to the end of it? */
	repeatsAfter(reached: number): boolean {
		return this.willRepeat && reached >= this.#end && this.#passage.back() < 0;
	}
	/** Goes back to the top of that page, or to where the stretch begins on it. pos: where that is in the script. */
	repeat(): number {
		const [top] = this.#ayatOn(this.#again!);
		this.#cursor = this.find(top, 0);
		this.#beginAgain(top);
		return this.#cursor;
	}
	/** The reader is at the start of this ayah: a page whose top is still to come, or is here, is recited anew from now. */
	#beginAgain(k: AyahKey) {
		if (this.#again === null) return;
		const ks = this.#ayatOn(this.#again);
		if (this.#stretch.indexOf(k) > this.#stretch.indexOf(ks[0])) return;
		this.#again = null;
		this.#recitation.again(ks);
	}

	/**
	 * Back: to the start of the current ayah, or of the one before if already there, and never into the opening. Possible slips
	 * stay. pos: where that is in the script, or null when its page has to be read again.
	 */
	back(): Spot & { pos: number | null } {
		const { k, w, ayahIndex } = this.place;
		const to = w > 0 && this.#cursor > this.#start ? k : this.#stretch[Math.max(0, ayahIndex - 1)];
		const at = this.find(to, 0);
		this.#beginAgain(to);
		this.#recitation.retry(this.#passage.items.slice(Math.max(this.#start, at), this.#cursor));
		if (at < 0) return { k: to, w: 0, pos: null };
		this.#cursor = Math.max(this.#start, at);
		return { k: to, w: this.place.w, pos: this.#cursor };
	}
	/** The question is asked once more, and what was said of it is to be said again. */
	restart() {
		this.#recitation.retry(this.#passage.items.slice(this.#start, this.#cursor));
	}

	/** Currently open possible slips over whole words across the whole sitting, in mushaf order. */
	openSlips = () => worded(this.#recitation.openSlips(), this.#wordText);
	/** the same over letters and vowels */
	doubts = () => worded(this.#recitation.doubts(), this.#wordText);
}
