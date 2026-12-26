// What a reader who is not looking is told by sound: that listening began or ended, that a word may have been left out or said as
// in another ayah, and that it has been put right. Nothing sounds while they recite: it waits for them to be quiet.
import type { WordId } from './types.ts';

export type Cue = 'start' | 'stop' | 'skip' | 'swap' | 'right';

/** [Hz, when it begins, how long it rings], in seconds. Told apart by their rhythm, not only by their pitch. */
const NOTES: Record<Cue, [number, number, number][]> = {
	start: [
		[523, 0, 0.16],
		[784, 0.13, 0.3],
	],
	stop: [
		[523, 0, 0.16],
		[349, 0.13, 0.34],
	],
	/** the same note twice */
	skip: [
		[440, 0, 0.13],
		[440, 0.17, 0.22],
	],
	/** there and back */
	swap: [
		[587, 0, 0.12],
		[466, 0.12, 0.12],
		[587, 0.24, 0.22],
	],
	/** one high note */
	right: [[1047, 0, 0.32]],
};
export const CUES = Object.keys(NOTES) as Cue[];
const LOUD = 0.16; // soft beside a voice
const GAP = 0.25; // seconds between one cue and the next
export const length = (c: Cue) => Math.max(...NOTES[c].map(([, at, long]) => at + long));

let ctx: AudioContext | null = null;
let until = 0; // when the last of what was asked for has rung out
/** Makes sound possible later on: to be called while the reader is tapping, or the browser keeps it silent. */
export function wake() {
	ctx ??= new AudioContext();
	void ctx.resume().catch(() => {});
}
/** Lets the device rest, once what is sounding is over. */
export function rest() {
	const mine = ctx;
	if (!mine) return;
	const end = until;
	setTimeout(
		() => until === end && void mine.suspend().catch(() => {}),
		(end - mine.currentTime) * 1000 + 300,
	);
}
/** ms until what was asked for has rung out */
export const ringing = () => (ctx ? Math.max(0, (until - ctx.currentTime) * 1000) : 0);
export function play(cues: Cue[]) {
	if (!cues.length) return;
	wake();
	const c = ctx!;
	let t = Math.max(c.currentTime + 0.03, until && until + GAP);
	for (const cue of cues) {
		for (const [hz, at, long] of NOTES[cue]) {
			const tone = new OscillatorNode(c, { frequency: hz });
			const gain = new GainNode(c, { gain: 0 });
			gain.gain.setValueAtTime(0, t + at);
			gain.gain.linearRampToValueAtTime(LOUD, t + at + 0.012);
			gain.gain.exponentialRampToValueAtTime(0.0005, t + at + long);
			tone.connect(gain).connect(c.destination);
			tone.start(t + at);
			tone.stop(t + at + long);
		}
		t += length(cue) + GAP;
	}
	until = t - GAP;
}

const HUSH = 3; // blocks of a tenth of a second without a voice: a breath, not the gap in a letter
/** Tells from how loud each block of sound is whether the reader is quiet. */
export class Quiet {
	#peak = 0;
	#run = 0;
	/** rms: of the latest tenth of a second. Returns whether they are quiet now. */
	hears(rms: number): boolean {
		this.#peak = Math.max(rms, this.#peak * 0.995);
		this.#run = rms < Math.max(0.003, this.#peak * 0.2) ? this.#run + 1 : 0;
		return this.#run >= HUSH;
	}
}

/** The slips to be told of, kept until the reader is quiet. */
export class Pings {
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
	/** The reader is quiet: tells them. */
	quiet() {
		if (!this.#waiting.length) return;
		const now = this.#waiting.splice(0);
		for (const { cue, words } of now) if (cue !== 'right') for (const w of words) this.#told.set(w, words);
		this.#play(now.map((x) => x.cue));
	}
	/** The reader moved on by hand. */
	forget() {
		this.#waiting = [];
		this.#told.clear();
	}
}
