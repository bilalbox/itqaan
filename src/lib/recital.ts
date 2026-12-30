// Listen: the qari through a stretch, sura after sura, and no further.
import { pauseVoice, playVoiceSura, resumeVoice } from './qari.svelte.ts';
import { runEnd } from './surahs.svelte.ts';
import type { AyahKey } from './types.ts';

export class Recital {
	/** goes up with everything asked of it: what was going on before then no longer counts */
	#round = 0;
	/** an ayah was paused in the middle */
	#held = false;
	#to: { at(n: number): void; paused(): void; over(): void };

	/** at: this ayah is next; paused: by a call, say; over: the end was reached, or a recording would not play. */
	constructor(to: { at(n: number): void; paused(): void; over(): void }) {
		this.#to = to;
	}
	/** Plays from ayah n on, from where it was paused if it was. */
	async play(ayat: readonly AyahKey[], n: number) {
		const mine = ++this.#round;
		let held = this.#held;
		this.#held = false;
		const cutOff = () => {
			if (mine !== this.#round) return;
			this.#round++;
			this.#held = true;
			this.#to.paused();
		};
		for (; n < ayat.length; n = runEnd(ayat, n) + 1) {
			this.#to.at(n);
			const how = await (held
				? resumeVoice(cutOff)
				: playVoiceSura(ayat, n, (at) => this.#to.at(at), cutOff));
			if (mine !== this.#round) return;
			if (how !== 'done') break;
			held = false;
		}
		this.#to.over();
	}
	pause() {
		this.#round++;
		this.#held = pauseVoice();
	}
	/** Forgets where it was paused. */
	drop() {
		this.#round++;
		this.#held = false;
	}
}
