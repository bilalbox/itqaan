// The slips over whole words that a qari is still to correct, for a reader who asked for it: each once, at the end of an ayah.
// What was put right meanwhile, or taken back, is let go. The sound of it is qari.svelte.ts; when it is quiet, listen.svelte.ts.
import { leadIn } from './qaris.ts';
import { before } from './recitation.ts';
import type { AyahKey, WordId } from './types.ts';

/** words of an ayah, from one to another, both counted */
export interface Span {
	k: AyahKey;
	from: number;
	to: number;
}

export class Prompts {
	#waiting: Span[] = [];

	/** A slip, over neighbouring words of an ayah. */
	ask(words: WordId[]) {
		const at = words.map((w) => Number(w.split('/')[1]));
		this.#waiting.push({ k: words[0].split('/')[0], from: Math.min(...at), to: Math.max(...at) });
	}
	/** Takes those of the ayat up to k, oldest first. open: is this word still in question? */
	take(k: AyahKey, open: (k: AyahKey, w: number) => boolean): Span[] {
		this.#waiting = this.#waiting.filter((x) => open(x.k, x.from) || open(x.k, x.to));
		const due = this.#waiting.filter((x) => before(x.k, k) <= 0);
		this.#waiting = this.#waiting.filter((x) => !due.includes(x));
		return due.sort((a, b) => before(a.k, b.k) || a.from - b.from);
	}
	/** They could not be told now. */
	giveBack(spans: Span[]) {
		this.#waiting.unshift(...spans);
	}
	forget() {
		this.#waiting = [];
	}
}

/** What is recited for the slips of one ayah, in order: with words to lead into each, and those that would run together as one. */
export function phrases(spans: Span[], words: string[]): Span[] {
	const out: Span[] = [];
	for (const { k, from, to } of spans) {
		const lead = leadIn(words, from);
		const last = out.at(-1);
		if (last && lead <= last.to + 1) last.to = Math.max(last.to, to);
		else out.push({ k, from: lead, to });
	}
	return out;
}
