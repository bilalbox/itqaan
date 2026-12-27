// Voice mode activity rules: range-bounded script across pages, place tracking, Prompt me, Back, Ask me openings, stretch
// completion once the last take is judged, and the open possible slips for the end list. No DOM or audio hardware here.
import type { Event, Sound } from '../listen/listener.ts';
import { type Expected, type Rival, rivals } from '../listen/swaps.ts';
import type { Marked } from '../listen/written.ts';
import { mushafIndex } from './data.ts';
import { openingEnd } from './qaris.ts';
import { pagesIn } from './range.ts';
import {
	type About,
	about,
	before,
	type Check,
	type Recitation,
	type Report,
	type Heard as Slips,
} from './recitation.ts';
import type { Text } from './script.ts';
import type { AyahKey, MushafIndex, PageData, WordId } from './types.ts';

interface Item {
	k: AyahKey;
	w: number;
	p: number;
}
export interface Place {
	k: AyahKey;
	/** next word expected in k (0 at the start of k; may equal ayah length once k is finished) */
	w: number;
	/** index of k in the current stretch */
	ayahIndex: number;
}
export interface Aimed {
	text: Text;
	startPos: number;
	opening?: { k: AyahKey; from: number; to: number };
	doneImmediately: boolean;
}
export interface PromptSpan {
	k: AyahKey;
	from: number;
	to: number;
	scriptFrom: number;
	scriptTo: number;
}
export interface OpenSlip {
	id: WordId;
	k: AyahKey;
	w: number;
	word: string;
	about: About;
	check: Check;
}

const AHEAD_PAGES = 2;

export class VoiceSession {
	#page: (p: number) => Promise<PageData>;
	#recitation: Recitation;
	#index: () => MushafIndex;

	#stretch: AyahKey[] = [];
	#stretchSet = new Set<AyahKey>();
	#pages: number[] = [];
	#loadedPages = 0;
	#items: Item[] = [];
	#sizes = new Map<AyahKey, number>();
	#wordText = new Map<WordId, string>();
	#aimed = 0;
	#loadingMore = false;

	#startPos = 0;
	#cursor = 0; // script index of the next expected word
	#heardAny = false;
	#reachedEnd = false;

	constructor(page: (p: number) => Promise<PageData>, recitation: Recitation, index?: MushafIndex) {
		this.#page = page;
		this.#recitation = recitation;
		this.#index = () => index ?? mushafIndex();
	}

	get heardAny(): boolean {
		return this.#heardAny;
	}
	get reachedEnd(): boolean {
		return this.#reachedEnd;
	}
	get startPos(): number {
		return this.#startPos;
	}
	get cursor(): number {
		return this.#cursor;
	}
	/** Current ayah and next expected word within the stretch. */
	get place(): Place {
		if (!this.#stretch.length) return { k: '1:1', w: 0, ayahIndex: 0 };
		if (this.#items.length && this.#cursor < this.#items.length) {
			const it = this.#items[this.#cursor];
			return { k: it.k, w: it.w, ayahIndex: this.#stretch.indexOf(it.k) };
		}
		const lastK = this.#stretch[this.#stretch.length - 1];
		return { k: lastK, w: this.#sizes.get(lastK) ?? 0, ayahIndex: this.#stretch.length - 1 };
	}

	/** Starts a new sitting (Hear me recite or Ask me): clears prior checks and begins a fresh weak-word session. */
	beginSitting() {
		this.#recitation.begin();
		this.#wordText.clear();
		this.#heardAny = false;
		this.#reachedEnd = false;
		this.#stretch = [];
		this.#stretchSet.clear();
		this.#pages = [];
		this.#loadedPages = 0;
		this.#items = [];
		this.#startPos = 0;
		this.#cursor = 0;
	}

	async #read(ps: number[]) {
		const items: Item[] = [];
		const words: Expected[] = [];
		const swaps: Rival[] = [];
		for (const p of ps) {
			const d = await this.#page(p);
			for (const k of Object.keys(d.v).sort(before)) {
				if (!this.#stretchSet.has(k)) continue;
				const v = d.v[k];
				this.#sizes.set(k, v.w.length);
				swaps.push(...rivals(v, words.length, k, p));
				v.w.forEach((w, i) => {
					this.#wordText.set(`${k}/${i}`, w.t);
					items.push({ k, w: i, p });
					words.push({ t: w.t, a: i === 0, k });
				});
			}
		}
		return { items, words, swaps };
	}

	/** Loads the opening pages of a stretch (whole range for drill, or one question for Ask me). */
	async aim(stretch: readonly AyahKey[], opts: { ask?: boolean } = {}): Promise<Aimed | null> {
		const mine = ++this.#aimed;
		const pages = pagesIn(stretch, this.#index());
		const initial = pages.slice(0, AHEAD_PAGES);
		this.#stretch = [...stretch];
		this.#stretchSet = new Set(stretch);
		this.#pages = pages;
		this.#loadedPages = 0;
		this.#items = [];
		this.#reachedEnd = false;
		this.#loadingMore = false;

		const read = await this.#read(initial);
		if (mine !== this.#aimed) return null;

		this.#loadedPages = initial.length;
		this.#items = read.items;

		let startPos = 0;
		let opening: { k: AyahKey; from: number; to: number } | undefined;
		let doneImmediately = false;
		if (opts.ask && stretch.length) {
			const firstK = stretch[0];
			const firstLen = this.#sizes.get(firstK) ?? 0;
			const firstWords = Array.from(
				{ length: firstLen },
				(_, i) => this.#wordText.get(`${firstK}/${i}`) ?? '',
			);
			const to = openingEnd(firstWords);
			opening = { k: firstK, from: 0, to };
			startPos = to + 1;
			doneImmediately = stretch.length === 1 && startPos >= firstLen;
		}

		this.#startPos = startPos;
		this.#cursor = startPos;
		return {
			text: { words: read.words, swaps: read.swaps },
			startPos,
			opening,
			doneImmediately,
		};
	}

	/** Loads the next page(s) of the stretch when more remain. Null if nothing left or already loading. */
	async more(): Promise<Text | null> {
		if (this.#loadingMore || this.#loadedPages >= this.#pages.length) return null;
		this.#loadingMore = true;
		const mine = this.#aimed;
		const nextPages = this.#pages.slice(this.#loadedPages, this.#loadedPages + 1);
		try {
			const read = await this.#read(nextPages);
			if (mine !== this.#aimed) return null;
			this.#loadedPages += nextPages.length;
			this.#items.push(...read.items);
			return { words: read.words, swaps: read.swaps };
		} finally {
			this.#loadingMore = false;
		}
	}

	/** Whether all pages of the current stretch have been loaded into the script. */
	get allLoaded(): boolean {
		return this.#loadedPages >= this.#pages.length;
	}

	/** Where a word stands in the loaded script, or -1. */
	find = (k: AyahKey, w: number): number => this.#items.findIndex((x) => x.k === k && x.w === w);

	/** The ayah that ends with this word, if one does. */
	ends(i: number): AyahKey | null {
		const it = this.#items[i];
		if (!it) return null;
		return this.#items[i + 1]?.k === it.k ? null : it.k;
	}

	/** Has any word of this word's ayah (at or after startPos) been heard? */
	begun(i: number): boolean {
		if (i < this.#startPos || i >= this.#items.length) return false;
		const { k } = this.#items[i];
		return this.#items.some(
			(x, idx) => idx >= this.#startPos && x.k === k && !this.#recitation.isHidden(k, x.w),
		);
	}

	#apply(events: Event[]): Slips {
		const items = this.#items;
		const reports: Report[] = [];
		for (const e of events) {
			if (e.i < this.#startPos || e.i >= items.length) continue;
			if (e.type === 'word') reports.push({ type: 'word', k: items[e.i].k, w: items[e.i].w });
			else if (e.type === 'skip')
				reports.push({ type: 'slip', words: [{ k: items[e.i].k, w: items[e.i].w }] });
			else if (e.type === 'swap') {
				const words = items
					.slice(e.i, e.i + e.n)
					.filter((_, d) => e.i + d >= this.#startPos)
					.map((x) => ({ k: x.k, w: x.w }));
				if (words.length) reports.push({ type: 'slip', words, alt: e.alt });
			}
		}
		if (!reports.length) return { slips: 0, first: false, asked: [], right: [] };
		return this.#recitation.heard(reports);
	}

	/** Processes live heard words from the follower, updates place, and tells whether more pages should be loaded. */
	heard(events: Event[]): Slips & { needMore: boolean; endedAyah: AyahKey | null } {
		const valid = events.filter((e) => e.i >= this.#startPos && e.i < this.#items.length);
		if (!valid.length)
			return { slips: 0, first: false, asked: [], right: [], needMore: false, endedAyah: null };
		this.#heardAny = true;
		const slips = this.#apply(valid);
		const last = valid.at(-1)!;
		const after = last.i + (last.type === 'swap' ? last.n : 1);
		this.#cursor = Math.max(this.#startPos, Math.min(after, this.#items.length));
		if (this.allLoaded && this.#cursor >= this.#items.length) this.#reachedEnd = true;
		else if (after < this.#items.length) this.#reachedEnd = false;

		const currentPage = this.#items[Math.min(last.i, this.#items.length - 1)].p;
		const lastLoadedPage = this.#pages[this.#loadedPages - 1];
		const needMore = !this.allLoaded && currentPage === lastLoadedPage;
		return { ...slips, needMore, endedAyah: this.ends(last.i) };
	}

	/** Processes post-take judged events (skips, swaps, recovered words). */
	judged(events: Event[]): Slips {
		const valid = events.filter((e) => e.i >= this.#startPos && e.i < this.#items.length);
		if (!valid.length) return { slips: 0, first: false, asked: [], right: [] };
		this.#heardAny = true;
		const slips = this.#apply(valid);
		const last = valid.at(-1)!;
		const after = last.i + (last.type === 'swap' ? last.n : 1);
		if (this.allLoaded && after >= this.#items.length) this.#reachedEnd = true;
		return slips;
	}

	/** Processes vowel/letter sound slips from a judged take. */
	sounds(xs: (Sound & { wasMarked: Marked; heardMarked: Marked | null })[]): Slips {
		const out: Slips = { slips: 0, first: false, asked: [], right: [] };
		const by = Map.groupBy(
			xs.filter((x) => {
				if (!this.#stretchSet.has(x.k)) return false;
				const idx = this.find(x.k, x.w);
				return idx < 0 || idx >= this.#startPos;
			}),
			(x) => x.k,
		);
		for (const [k, list] of by) {
			const o = this.#recitation.doubted(
				k,
				list.map((x) => ({ word: x.w, was: x.wasMarked, heard: x.heardMarked })),
			);
			out.slips += o.slips;
			out.first ||= o.first;
		}
		return out;
	}

	/** Called when a take has ended and been judged: returns true if the current stretch is now finished. */
	settled(): boolean {
		return this.#reachedEnd;
	}

	/**
	 * Prompt me: returns the current word and the next two (stopping at the end of the ayah) and records a miss in weak words.
	 */
	prompt(): PromptSpan | null {
		if (!this.#items.length) return null;
		const idx = Math.min(Math.max(this.#cursor, this.#startPos), this.#items.length - 1);
		const { k, w } = this.#items[idx];
		const size = this.#sizes.get(k) ?? w + 1;
		const to = Math.min(w + 2, size - 1);
		this.#recitation.peek(k, w);
		const scriptTo = Math.min(idx + (to - w), this.#items.length - 1);
		return { k, from: w, to, scriptFrom: idx, scriptTo };
	}

	/**
	 * Back: returns to the start of the current ayah, or to the previous ayah if already at its start, clamped to the stretch
	 * start (and after the opening in Ask me). Keeps existing possible slips intact.
	 */
	back(): number {
		if (!this.#items.length) return this.#startPos;
		const { k, w, ayahIndex } = this.place;
		let targetIdx: number;
		if (w > 0 && !(ayahIndex === 0 && this.#cursor <= this.#startPos)) {
			targetIdx = Math.max(this.#startPos, this.find(k, 0));
		} else {
			const prevK = this.#stretch[Math.max(0, ayahIndex - 1)];
			targetIdx = Math.max(this.#startPos, this.find(prevK, 0));
		}
		this.#reachedEnd = false;
		this.#cursor = targetIdx;
		return targetIdx;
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
