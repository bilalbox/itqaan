// Voice mode activity rules: the script of a chosen stretch across its pages, the reader's place in it, Prompt me, Back, Ask me
// openings, when the stretch is finished, and the open possible slips for the end list. No DOM or audio hardware here.
import { AHEAD } from '../listen/follower.ts';
import type { Event } from '../listen/listener.ts';
import type { Marked } from '../listen/written.ts';
import { mushafIndex, pageOfAyah } from './data.ts';
import { Passage, type Text } from './passage.ts';
import { openingEnd, type Span } from './qaris.ts';
import { pagesIn } from './range.ts';
import {
	type About,
	about,
	type Check,
	type Recitation,
	type Heard as Slips,
	type Spot,
} from './recitation.ts';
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
export interface OpenSlip {
	id: WordId;
	k: AyahKey;
	w: number;
	word: string;
	about: About;
	check: Check;
}

const NONE: Slips = { slips: 0, first: false, asked: [], right: [] };

export class Sitting {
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

	/** Starts a new sitting (Hear me recite or Ask me): clears prior slips, and words can be missed or known afresh. */
	begin() {
		this.#aimed++;
		this.#recitation.begin();
		this.#wordText.clear();
		this.#heardAny = false;
		this.#stretch = [];
		this.#pages = [];
		this.#read = 0;
		this.#passage.items = [];
		this.#start = this.#cursor = 0;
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

	/** Only what is the reader's, and not of the opening. */
	#own = (events: Event[]) => events.filter((e) => e.i >= this.#start && e.i < this.#passage.items.length);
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
		const own = this.#own(events).filter((e) => this.#passage.begun(e.i, this.#start));
		if (!own.length) return NONE;
		this.#heardAny = true;
		return this.#recitation.heard(this.#passage.reports(own));
	}
	/** Letters and vowels that sounded otherwise in a judged take. */
	sounds(xs: (Spot & { was: Marked; heard: Marked | null })[]): Slips {
		const out = { ...NONE };
		const own = xs.filter((x) => this.find(x.k, x.w) >= this.#start);
		for (const [k, of] of Map.groupBy(own, (x) => x.k)) {
			const o = this.#recitation.doubted(
				k,
				of.map(({ w, was, heard }) => ({ word: w, was, heard })),
			);
			out.slips += o.slips;
			out.first ||= o.first;
		}
		return out;
	}
	/** Is the stretch finished by a judged take that reached this far? Only the take with its last word finishes it. */
	finishedBy(reached: number): boolean {
		return this.#allRead && reached >= this.#passage.items.length;
	}

	/** Prompt me: the current word and the next two, or up to the end of the ayah. It counts as a miss. */
	prompt(): PromptSpan | null {
		const { items } = this.#passage;
		if (!items.length) return null;
		const at = Math.min(this.#cursor, items.length - 1);
		const { k, w } = items[at];
		const to = Math.min(w + 2, this.#sizes.get(k)! - 1);
		this.#recitation.peek(k, w);
		return { k, from: w, to, script: [at, at + to - w] };
	}

	/**
	 * Back: to the start of the current ayah, or of the one before if already there, and never into the opening. Possible slips
	 * stay. pos: where that is in the script, or null when its page has to be read again.
	 */
	back(): Spot & { pos: number | null } {
		const { k, w, ayahIndex } = this.place;
		const to = w > 0 && this.#cursor > this.#start ? k : this.#stretch[Math.max(0, ayahIndex - 1)];
		const at = this.find(to, 0);
		if (at < 0) return { k: to, w: 0, pos: null };
		this.#cursor = Math.max(this.#start, at);
		return { k: to, w: this.place.w, pos: this.#cursor };
	}

	/** Currently open possible slips across the whole sitting, in mushaf order. */
	openSlips(): OpenSlip[] {
		return this.#recitation.openChecks().map(({ k, w, check }) => ({
			id: check.prev[0].id,
			k,
			w,
			word: check.prev.map((p) => this.#wordText.get(p.id) ?? '').join(' '),
			about: about(check),
			check,
		}));
	}
}
