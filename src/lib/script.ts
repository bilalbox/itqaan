// The script of a listening: the words expected, in order, over the pages being followed and the one after them; and when the
// page is recited and should turn. No microphone, worker or screen here: listen.svelte.ts has those.
import type { Event } from '../listen/listener.ts';
import { type Expected, type Rival, rivals } from '../listen/swaps.ts';
import { PAGES } from './prefs.svelte.ts';
import { before, type Recitation, type Report, type Heard as Slips } from './recitation.ts';
import type { AyahKey, PageData } from './types.ts';

interface Item {
	k: AyahKey;
	w: number;
	p: number;
}
/** what the follower is to be given */
export interface Text {
	words: Expected[];
	swaps: Rival[];
}
/** turn when the reader has had a moment, or at once because they are already on the next page */
export type Turn = 'soon' | 'now' | null;

export class Script {
	#items: Item[] = [];
	#pages: number[] = [];
	#last = 0; // the last page in the script
	#aimed = 0; // only the latest aim counts
	#turning = false;
	#page: (p: number) => Promise<PageData>;
	#recitation: Recitation;
	#wait: (ms: number) => Promise<void>;

	constructor(
		page: (p: number) => Promise<PageData>,
		recitation: Recitation,
		wait: (ms: number) => Promise<void>,
	) {
		this.#page = page;
		this.#recitation = recitation;
		this.#wait = wait;
	}

	async #read(ps: number[]) {
		const items: Item[] = [];
		const words: Expected[] = [];
		const swaps: Rival[] = [];
		for (const p of ps) {
			if (p > PAGES) break;
			const d = await this.#page(p);
			for (const k of Object.keys(d.v).sort(before)) {
				swaps.push(...rivals(d.v[k], words.length));
				d.v[k].w.forEach((w, i) => {
					items.push({ k, w: i, p });
					words.push({ t: w.t, a: i === 0, k });
				});
			}
		}
		return { items, words, swaps };
	}

	/** is any of these pages one being followed? */
	follows = (open: number[]) => open.some((p) => this.#pages.includes(p));
	/** has any word of this one's ayah been said or shown? Not once it is hidden to be tried again. */
	begun(i: number): boolean {
		const { k } = this.#items[i];
		return this.#items.some((x) => x.k === k && !this.#recitation.isHidden(k, x.w));
	}
	/** the ayah that ends with this word, if one does */
	ends(i: number): AyahKey | null {
		const { k } = this.#items[i];
		return this.#items[i + 1]?.k === k ? null : k;
	}
	/** where a word stands, or -1 */
	find = (k: AyahKey, w: number) => this.#items.findIndex((x) => x.k === k && x.w === w);
	/** where the first word still hidden stands; a gap already asked about is behind the reader */
	next(): number {
		const i = this.#items.findIndex(
			(x) => this.#recitation.isHidden(x.k, x.w) && !this.#recitation.check(x.k, x.w),
		);
		return i < 0 ? this.#items.length : i;
	}
	/** Takes the text of the pages on screen. Null when a later aim has replaced this one. */
	async aim(open: number[]): Promise<Text | null> {
		const mine = ++this.#aimed;
		const ps = [...open, open.at(-1)! + 1];
		const x = await this.#read(ps);
		if (mine !== this.#aimed) return null;
		this.#pages = open;
		this.#last = ps.at(-1)!;
		this.#items = x.items;
		return { words: x.words, swaps: x.swaps };
	}
	/** Passes what was heard to the recitation, and says whether to turn. onScreen: the ayat there now. */
	heard(events: Event[], onScreen: () => AyahKey[]): Slips & { turn: Turn } {
		const items = this.#items;
		const spot = (i: number) => ({ k: items[i].k, w: items[i].w });
		const reports: Report[] = [];
		for (const e of events) {
			if (e.type === 'word') reports.push({ type: 'word', ...spot(e.i) });
			if (e.type === 'skip') reports.push({ type: 'slip', words: [spot(e.i)] });
			if (e.type === 'swap') {
				const words = items.slice(e.i, e.i + e.n).map((x) => ({ k: x.k, w: x.w }));
				reports.push({ type: 'slip', words, alt: e.alt });
			}
		}
		const slips = this.#recitation.heard(reports);
		const now = onScreen();
		const word = events.findLast((e) => e.type === 'word');
		const end = this.#pages.at(-1)!;
		const ahead = word !== undefined && items[word.i].p > end; // a gap may be left behind: go where the reader is
		const done = now.length > 0 && now.every(this.#recitation.isShown) && items.some((x) => x.p > end);
		return { ...slips, turn: ahead ? 'now' : done ? 'soon' : null };
	}
	/**
	 * Reads on, so that the follower keeps running across the turn. Null when there is nothing to do: a turn is already under way,
	 * the next page could not be read (the next word heard tries again), or `still` says the reader is no longer here.
	 */
	async onward(turn: 'soon' | 'now', open: number[], still: () => boolean): Promise<Text | null> {
		if (this.#turning) return null;
		this.#turning = true;
		const aimed = this.#aimed;
		const next = open.at(-1)! + 1;
		const add = open.length > 1 ? [next + 1, next + 2] : [next + 1];
		try {
			const x = await this.#read(add.filter((p) => p > this.#last));
			await this.#wait(turn === 'now' ? 0 : 700);
			if (aimed !== this.#aimed || !still()) return null;
			this.#pages = open.length > 1 ? [next, next + 1] : [next];
			this.#items.push(...x.items);
			this.#last = add.at(-1)!;
			return { words: x.words, swaps: x.swaps };
		} catch (e) {
			console.warn('listen: next page', e);
			return null;
		} finally {
			this.#turning = false;
		}
	}
}
