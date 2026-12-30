// The words expected in a listening, in order, and where each stands: what the script of the open pages (script.ts) and that of a
// Voice mode sitting (sitting.ts) are both made of.
import type { Event } from '../listen/listener.ts';
import { type Expected, type Rival, rivals } from '../listen/swaps.ts';
import { before, type Recitation, type Report, type Spot } from './recitation.ts';
import type { AyahKey, PageData } from './types.ts';

export interface Item extends Spot {
	p: number;
}
/** what the follower is to be given */
export interface Text {
	words: Expected[];
	swaps: Rival[];
}

export class Passage {
	items: Item[] = [];
	#page: (p: number) => Promise<PageData>;
	#recitation: Recitation;

	constructor(page: (p: number) => Promise<PageData>, recitation: Recitation) {
		this.#page = page;
		this.#recitation = recitation;
	}
	/** Reads pages, without taking them in. wanted: which of their ayat. */
	async read(ps: number[], wanted: (k: AyahKey) => boolean = () => true): Promise<Text & { items: Item[] }> {
		const items: Item[] = [];
		const words: Expected[] = [];
		const swaps: Rival[] = [];
		for (const p of ps) {
			const d = await this.#page(p);
			for (const k of Object.keys(d.v).sort(before)) {
				if (!wanted(k)) continue;
				swaps.push(...rivals(d.v[k], words.length, k, p));
				d.v[k].w.forEach((w, i) => {
					items.push({ k, w: i, p });
					words.push({ t: w.t, a: i === 0, k });
				});
			}
		}
		return { items, words, swaps };
	}
	/** where a word stands, or -1 */
	find = (k: AyahKey, w: number) => this.items.findIndex((x) => x.k === k && x.w === w);
	/** the ayah that ends with this word, if one does */
	ends(i: number): AyahKey | null {
		const { k } = this.items[i];
		return this.items[i + 1]?.k === k ? null : k;
	}
	/** has any word of this one's ayah, from word `from` on, been said or shown? Not once it is hidden to be tried again. */
	begun(i: number, from = 0): boolean {
		const { k } = this.items[i];
		return this.items.some((x, n) => n >= from && x.k === k && !this.#recitation.isHidden(k, x.w));
	}
	/** Is this still about what is being recited? Of a part passed over, the reader has begun what comes after it. */
	counts = (e: Event, from = 0): boolean =>
		this.begun(e.type === 'skip' && e.n ? Math.min(e.i + e.n, this.items.length - 1) : e.i, from);
	/** where the reader is to go on, if they have passed over a part and not said it since; or -1 */
	back(): number {
		const at = this.#recitation.passed();
		return at ? this.find(at.k, at.w) : -1;
	}
	/** What was heard, as the recitation is told of it. */
	reports(events: Event[]): Report[] {
		const spot = ({ k, w }: Item): Spot => ({ k, w });
		return events.map((e): Report => {
			if (e.type === 'word') return { type: 'word', ...spot(this.items[e.i]) };
			const words = this.items.slice(e.i, e.i + (e.n ?? 1)).map(spot);
			if (e.type === 'skip') return { type: 'slip', about: e.n ? 'passed' : 'skip', words };
			return { type: 'slip', about: e.alt ? 'swap' : 'other', words, alt: e.alt };
		});
	}
}
