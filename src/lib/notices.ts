// When a reciter who is not looking is told of a possible slip: by a ping once they are quiet, and, if they asked for it, by a qari
// who corrects them once the ayah is over, or at once where they passed over a part of the text. It is told what happens and decides
// what sounds. The sounds are handed in, so that tests can stand in for them: cues.ts and qari.svelte.ts make them.
import type { Cue } from './cues.ts';
import type { Cues } from './prefs.svelte.ts';
import type { Span } from './qaris.ts';
import { type About, before, type Heard, type WordSlip, wordsOf } from './recitation.ts';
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
	/** They were told how the part they passed over begins, and are to go on from there, or from after these words. */
	sentBack(opening: Span): void;
}

const PATIENCE = 40; // blocks of a tenth of a second: who recites on past a part of the text without a breath is told after these
const AFTER = 400; // ms of quiet after a ping: they are the reciter's

export class Notices {
	#to: Telling;
	#pings: Pings;
	#corrections = new Corrections();
	#listening = false;
	#still = new Quiet();
	/** they are quiet now */
	#calm = false;
	/** blocks heard since a part was passed over that they were not told of yet */
	#untold: number | null = null;
	/** the reciter has just come to the end of this ayah */
	#ended: AyahKey | null = null;
	#correcting = false;
	#telling: Promise<void> = Promise.resolve();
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
		if (this.#wants() !== 'silent') this.#pings.quiet();
		this.#forgetCorrections();
	}
	/** All that was to be recited has been, and judged: what is still to be told is told now. Settled then. */
	async last() {
		if (this.#wants() === 'silent') return;
		this.#pings.quiet();
		await this.#telling;
		const mine = this.#round;
		const spans = this.#wants() === 'reciter' ? this.#corrections.take(null, this.#open) : [];
		await this.#tell(
			spans,
			AFTER,
			() => mine === this.#round,
			(x) => this.#to.corrected(x),
		);
	}
	/** What was heard: possible slips, and words put right. */
	heard({ asked, right }: Pick<Heard, 'asked' | 'right'>) {
		const wants = this.#wants();
		if (wants === 'silent') return;
		this.#pings.right(right);
		for (const x of asked) this.#pings.ask(x);
		if (asked.some((x) => x.about === 'passed')) this.#untold ??= 0;
		if (!this.#listening) this.#pings.quiet();
		else if (wants === 'reciter') for (const x of asked) this.#corrections.ask(x);
	}
	/** Where the reciter is: at the end of this ayah, or of none. */
	at(end: AyahKey | null) {
		this.#ended = end;
	}
	/** How loud the latest tenth of a second was. Not calm while the qari is heard in it. */
	hears(rms: number, qari: boolean) {
		const wants = this.#wants();
		this.#calm = this.#still.hears(rms) && !qari;
		if (this.#untold !== null) this.#untold++;
		const overdue = !qari && (this.#untold ?? 0) > PATIENCE;
		if (!this.#calm && !overdue) return;
		this.#untold = null;
		this.#pings.quiet();
		if (wants === 'reciter') void this.#correct();
	}
	/** The reciter is quiet, and nobody is correcting them. */
	get calm(): boolean {
		return this.#calm && !this.#correcting;
	}
	/** The reciter moved on by hand. */
	moved() {
		this.#pings.forget();
		this.#forgetCorrections();
		if (this.#correcting) this.#to.silence();
	}

	#forgetCorrections() {
		this.#round++;
		this.#untold = null;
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
	#open = (k: AyahKey, w: number) => this.#to.inQuestion(k, w);
	/**
	 * Corrects what was missed. A part of the text passed over is told of at the first breath, or soon without one: they are to go back.
	 * Words, once the ayah has ended. Whoever has already gone on is told at the end of the next, and then even if they go on again.
	 */
	async #correct() {
		if (this.#correcting) return;
		const mine = this.#round;
		const wanted = () => mine === this.#round && this.#to.wants() === 'reciter';
		const part = this.#corrections.takePart(this.#open);
		if (part)
			return this.#tell([part], 0, wanted, () => {
				this.#corrections.clearParts();
				this.#pings.drop('passed');
				this.#untold = null;
				this.#to.sentBack(part);
			});

		const at = this.#ended;
		if (!at) return;
		// what was known before this ayah need not wait until this one is judged
		const rested = this.#to.rested();
		const spans = this.#corrections.take(at, this.#open, !rested);
		const late = spans.some((x) => this.#corrections.late.has(x));
		const here = () => this.#ended === at && this.#calm && (!rested || this.#to.rested());
		await this.#tell(
			spans,
			rested ? AFTER : 0,
			() => wanted() && (late || here()),
			(x) => {
				this.#ended = null;
				this.#to.corrected(x);
			},
		);
	}
	/** Has the qari say these, ms after the pings, if ready() still. told: what follows, unless they moved on by hand meanwhile. */
	#tell(spans: Span[], ms: number, ready: () => boolean, told: (spans: Span[]) => void): Promise<void> {
		if (!spans.length) return Promise.resolve();
		this.#correcting = true;
		const mine = this.#round;
		const telling = async () => {
			try {
				await this.#to.afterPings(ms);
				const how = await this.#to.correct(spans, ready);
				if (mine !== this.#round) return;
				if (how === 'later') this.#corrections.giveBack(spans);
				if (how === 'told') told(spans);
			} finally {
				this.#correcting = false;
			}
		};
		this.#telling = telling();
		return this.#telling;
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

type SlipCue = 'skip' | 'swap' | 'passed';
/** The sound that tells of a slip over words. */
export const cueOf = (about: About): SlipCue => (about === 'skip' || about === 'passed' ? about : 'swap');

/** The slips to ping about, kept until the reciter is quiet. */
class Pings {
	#waiting: { cue: SlipCue | 'right'; words: WordId[] }[] = [];
	/** told of, and not put right yet */
	#told = new Map<WordId, WordId[]>();
	#play: (cues: Cue[]) => void;

	constructor(play: (cues: Cue[]) => void) {
		this.#play = play;
	}
	ask(slip: WordSlip) {
		this.#waiting.push({ cue: cueOf(slip.about), words: wordsOf(slip) });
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
	drop(cue: SlipCue) {
		this.#waiting = this.#waiting.filter((x) => x.cue !== cue);
	}
	forget() {
		this.#waiting = [];
		this.#told.clear();
	}
}

/** The slips still to be corrected, each once. What was put right meanwhile, or taken back, is let go. */
class Corrections {
	#waiting: Span[] = [];
	/** where parts begin that were passed over */
	#parts: Span[] = [];
	/** those that could not be told when their time had come */
	readonly late = new WeakSet<Span>();

	ask({ k, from, to, about }: WordSlip) {
		(about === 'passed' ? this.#parts : this.#waiting).push({ k, from, to });
	}
	/** Takes those of the ayat up to k, or all, oldest first. earlier: only those of ayat before it. */
	take(k: AyahKey | null, open: (k: AyahKey, w: number) => boolean, earlier = false): Span[] {
		this.#waiting = this.#waiting.filter((x) => open(x.k, x.from) || open(x.k, x.to));
		const due = this.#waiting.filter(
			(x) => k === null || (earlier ? before(x.k, k) < 0 : before(x.k, k) <= 0),
		);
		this.#waiting = this.#waiting.filter((x) => !due.includes(x));
		return due.sort((a, b) => before(a.k, b.k) || a.from - b.from);
	}
	/** Takes the first part that was passed over: whoever goes back to it comes to the others. */
	takePart(open: (k: AyahKey, w: number) => boolean): Span | null {
		const [first] = this.#parts
			.splice(0)
			.filter((x) => open(x.k, x.from) || open(x.k, x.to))
			.sort((a, b) => before(a.k, b.k) || a.from - b.from);
		return first ?? null;
	}
	/** They could not be told now. */
	giveBack(spans: Span[]) {
		for (const x of spans) this.late.add(x);
		this.#waiting.unshift(...spans);
	}
	clearParts() {
		this.#parts = [];
	}
	forget() {
		this.#waiting = [];
		this.#parts = [];
	}
}
