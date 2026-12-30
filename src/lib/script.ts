// The script of a listening: the words expected, in order, over the pages being followed and the one after them; and when the
// page is recited and should turn. No microphone, worker or screen here: listen.svelte.ts has those.
import type { Event } from '../listen/listener.ts';
import { Passage, type Text } from './passage.ts';
import { PAGES } from './prefs.svelte.ts';
import type { Recitation, Heard as Slips } from './recitation.ts';
import type { AyahKey, PageData } from './types.ts';

/** turn when the reader has had a moment, or at once because they are already on the next page */
export type Turn = 'soon' | 'now' | null;

export class Script {
	#passage: Passage;
	#pages: number[] = [];
	#last = 0; // the last page in the script
	#aimed = 0; // only the latest aim counts
	#turning = false;
	#recitation: Recitation;
	#wait: (ms: number) => Promise<void>;

	constructor(
		page: (p: number) => Promise<PageData>,
		recitation: Recitation,
		wait: (ms: number) => Promise<void>,
	) {
		this.#passage = new Passage(page, recitation);
		this.#recitation = recitation;
		this.#wait = wait;
	}

	#read = (ps: number[]) => this.#passage.read(ps.filter((p) => p <= PAGES));

	/** is any of these pages one being followed? */
	follows = (open: number[]) => open.some((p) => this.#pages.includes(p));
	counts = (e: Event) => this.#passage.counts(e);
	ends = (i: number) => this.#passage.ends(i);
	find = (k: AyahKey, w: number) => this.#passage.find(k, w);
	/** where the reader is to go on after passing over a part of the text, if they have not said it since; or -1 */
	back = () => this.#passage.back();
	/** where the first word still hidden stands; a gap already asked about is behind the reader, but not a part passed over */
	next(): number {
		const back = this.back();
		if (back >= 0) return back;
		const i = this.#passage.items.findIndex(
			(x) => this.#recitation.isHidden(x.k, x.w) && !this.#recitation.slipAt(x.k, x.w),
		);
		return i < 0 ? this.#passage.items.length : i;
	}
	/** Takes the text of the pages on screen. Null when a later aim has replaced this one. */
	async aim(open: number[]): Promise<Text | null> {
		const mine = ++this.#aimed;
		const ps = [...open, open.at(-1)! + 1];
		const x = await this.#read(ps);
		if (mine !== this.#aimed) return null;
		this.#pages = open;
		this.#last = ps.at(-1)!;
		this.#passage.items = x.items;
		return { words: x.words, swaps: x.swaps };
	}
	/** Passes what was heard to the recitation, and says whether to turn. onScreen: the ayat there now. */
	heard(events: Event[], onScreen: () => AyahKey[]): Slips & { turn: Turn } {
		const { items } = this.#passage;
		const slips = this.#recitation.heard(this.#passage.reports(events));
		const now = onScreen();
		const word = events.findLast((e) => e.type === 'word');
		const end = this.#pages.at(-1)!;
		const ahead = word !== undefined && items[word.i].p > end; // a gap may be left behind: go where the reader is
		const done = now.every(this.#recitation.isShown) && items.some((x) => x.p > end);
		const held = this.#recitation.passed() !== null; // they are to go back first
		return { ...slips, turn: held ? null : ahead ? 'now' : done ? 'soon' : null };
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
			this.#passage.items.push(...x.items);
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
