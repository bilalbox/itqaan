// The sounds for a reader who is not looking: that listening began or ended, that a word may have been left out or said as in
// another ayah, that a part of the text was passed over, that a word has been put right, and that a page is to be recited again. When those about a slip sound is decided in notices.ts.

export type Cue = 'start' | 'stop' | 'skip' | 'swap' | 'passed' | 'right' | 'again';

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
	/** a low note three times */
	passed: [
		[330, 0, 0.1],
		[330, 0.14, 0.1],
		[330, 0.28, 0.24],
	],
	/** one high note */
	right: [[1047, 0, 0.32]],
	/** three steps down */
	again: [
		[784, 0, 0.12],
		[659, 0.14, 0.12],
		[523, 0.28, 0.24],
	],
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
