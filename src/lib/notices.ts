// When a reciter who is not looking is told of a possible slip: by a ping once they are quiet, and, if they asked for it, by a qari
// who corrects them once the ayah is over. It is told what happens and decides what sounds. The sounds are handed in, so that tests
// can stand in for them: cues.ts and qari.svelte.ts make them.
import type { Cue } from './cues.ts';
import type { Cues } from './prefs.svelte.ts';
import type { Span } from './qaris.ts';
import { before, type Heard } from './recitation.ts';
import type { AyahKey, WordId } from './types.ts';

export interface Telling {
	/** what the reciter wants to hear now. A change counts for what is heard from then on. */
	wants(): Cues;
	ping(cues: Cue[]): void;
	/** Waits until the pings have rung out, and ms more. */
	afterPings(ms: number): Promise<void>;
	/** Has the qari correct these. ready: asked again once he could begin. later: he could not begin yet; never: he cannot at all. */
	correct(spans: Span[], ready: () => boolean): Promise<'told' | 'later' | 'never'>;
	/** Stops a correction. */
	silence(): void;
	/** all that was said has been judged, and nothing more has been heard */
	rested(): boolean;
	/** is this word left out or swapped, for all that is known? */
	inQuestion(k: AyahKey, w: number): boolean;
	/** The reciter was corrected on these, and may say them again. */
	corrected(spans: Span[]): void;
}

const AFTER = 400; // ms of quiet after a ping: they are the reciter's

export class Notices {
	#to: Telling;
	#pings: Pings;
	#corrections = new Corrections();
	#listening = false;
	#still = new Quiet();
	/** they are quiet now */
	#calm = false;
	/** the reciter has just come to the end of this ayah */
	#ended: AyahKey | null = null;
	#correcting = false;
	/** goes up when they move on by hand, or listening begins or ends: what was to be corrected before then is forgotten */
	#round = 0;

	constructor(to: Telling) {
		this.#to = to;
		this.#pings = new Pings((cues) => to.ping(cues));
	}
	/** Listening begins. */
	begin() {
		this.moved();
		this.#listening = true;
		this.#still = new Quiet();
		this.#calm = false;
	}
	/** Listening is over. What was said last is still judged, and pinged about at once; nothing is corrected any more. */
	over() {
		this.#listening = false;
		this.#forgetCorrections();
	}
	/** What was heard: possible slips, and words put right. */
	heard({ asked, right }: Pick<Heard, 'asked' | 'right'>) {
		const wants = this.#wants();
		if (wants === 'silent') return;
		this.#pings.right(right);
		for (const x of asked) this.#pings.ask(x.about, x.words);
		if (!this.#listening) this.#pings.quiet();
		else if (wants === 'reciter') for (const x of asked) this.#corrections.ask(x.words);
	}
	/** Where the reciter is: at the end of this ayah, or of none. */
	at(end: AyahKey | null) {
		this.#ended = end;
	}
	/** How loud the latest tenth of a second was. Not calm while the qari is heard in it. */
	hears(rms: number, qari: boolean) {
		const wants = this.#wants();
		this.#calm = this.#still.hears(rms) && !qari;
		if (!this.#calm) return;
		this.#pings.quiet();
		if (wants === 'reciter') void this.#correct();
	}
	/** The reciter moved on by hand. */
	moved() {
		this.#pings.forget();
		this.#forgetCorrections();
		if (this.#correcting) this.#to.silence();
	}

	#forgetCorrections() {
		this.#round++;
		this.#corrections.forget();
		this.#ended = null;
	}
	/** What they want to hear. What they did not want is not kept for when they do. */
	#wants(): Cues {
		const wants = this.#to.wants();
		if (wants === 'silent') this.#pings.forget();
		if (wants !== 'reciter') this.#corrections.forget();
		return wants;
	}
	/** Corrects what was missed up to the ayah that has ended. Whoever has already gone on is told at the end of the next. */
	async #correct() {
		const at = this.#ended;
		if (this.#correcting || !at || !this.#to.rested()) return;
		const spans = this.#corrections.take(at, (k, w) => this.#to.inQuestion(k, w));
		if (!spans.length) return;
		this.#correcting = true;
		const mine = this.#round;
		const here = () => mine === this.#round && this.#ended === at;
		try {
			await this.#to.afterPings(AFTER);
			const ready = () => here() && this.#calm && this.#to.wants() === 'reciter' && this.#to.rested();
			const how = await this.#to.correct(spans, ready);
			if (how === 'later' && mine === this.#round) this.#corrections.giveBack(spans);
			if (how !== 'told' || !here()) return;
			this.#ended = null;
			this.#to.corrected(spans);
		} finally {
			this.#correcting = false;
		}
	}
}

const HUSH = 3; // blocks of a tenth of a second without a voice: a breath, not the gap in a letter
/** Tells from how loud each block of sound is whether the reciter is quiet. */
class Quiet {
	#peak = 0;
	#run = 0;
	hears(rms: number): boolean {
		this.#peak = Math.max(rms, this.#peak * 0.995);
		this.#run = rms < Math.max(0.003, this.#peak * 0.2) ? this.#run + 1 : 0;
		return this.#run >= HUSH;
	}
}

/** The slips to ping about, kept until the reciter is quiet. */
class Pings {
	#waiting: { cue: 'skip' | 'swap' | 'right'; words: WordId[] }[] = [];
	/** told of, and not put right yet */
	#told = new Map<WordId, WordId[]>();
	#play: (cues: Cue[]) => void;

	constructor(play: (cues: Cue[]) => void) {
		this.#play = play;
	}
	/** A slip, over the words it is about. */
	ask(cue: 'skip' | 'swap', words: WordId[]) {
		this.#waiting.push({ cue, words });
	}
	/** These have been said as they are. A slip put right before it was told of is not told of at all. */
	right(words: WordId[]) {
		for (const w of words) {
			const n = this.#waiting.findIndex((x) => x.cue !== 'right' && x.words.includes(w));
			if (n >= 0) this.#waiting.splice(n, 1);
			const slip = this.#told.get(w);
			if (!slip) continue;
			for (const x of slip) this.#told.delete(x);
			this.#waiting.push({ cue: 'right', words: slip });
		}
	}
	/** The reciter is quiet: tells them. */
	quiet() {
		if (!this.#waiting.length) return;
		const now = this.#waiting.splice(0);
		for (const { cue, words } of now) if (cue !== 'right') for (const w of words) this.#told.set(w, words);
		this.#play(now.map((x) => x.cue));
	}
	forget() {
		this.#waiting = [];
		this.#told.clear();
	}
}

/** The slips still to be corrected: each once, at the end of an ayah. What was put right meanwhile, or taken back, is let go. */
class Corrections {
	#waiting: Span[] = [];

	/** A slip, over neighbouring words of an ayah. */
	ask(words: WordId[]) {
		const at = words.map((w) => Number(w.split('/')[1]));
		this.#waiting.push({ k: words[0].split('/')[0], from: Math.min(...at), to: Math.max(...at) });
	}
	/** Takes those of the ayat up to k, oldest first. */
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
