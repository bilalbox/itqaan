// What listening in murājaʿah and in Voice mode have in common, besides the microphone: how the script sounds, how a letter that
// sounded otherwise is shown, the notices, and keeping the screen on.
import type { Listener, Sound } from '../listen/listener.ts';
import { voice, write } from '../listen/model.svelte.ts';
import { type Marked, written } from '../listen/written.ts';
import { play, ringing } from './cues.ts';
import { pageData } from './data.ts';
import { wait } from './dom.ts';
import { Notices, type Telling } from './notices.ts';
import type { Text } from './passage.ts';
import { prefs } from './prefs.svelte.ts';
import { silence } from './qari.svelte.ts';
import { reciting } from './reciting.ts';
import type { AyahKey } from './types.ts';

/** ms with no word of the text heard, after which listening ends: a forgotten phone would run itself flat */
export const IDLE = 5 * 60_000;

let ending: Promise<unknown> = Promise.resolve();
/** Settled once every listening before now is over and judged, in murājaʿah and in Voice mode: the SDK has one take open at a time. */
export const ended = () => ending;
/** Ends a listening. What was said last is still judged, and counts for the recitation going on now: settled then. */
export function letGo(l: Listener): Promise<unknown> {
	ending = Promise.all([ending, l.stop().catch((e) => console.warn('listen: stop', e))]);
	reciting.judges(ending);
	return ending;
}

/** the script as it sounds */
export const spokenText = (x: Text) =>
	voice(x.words, x.swaps, async (k, p) => (await pageData(p)).v[k].w.map((w) => w.t));

/** What sounded otherwise in its word as the page writes it, or by itself where it cannot be placed there. */
export function shown(x: Sound): { was: Marked; heard: Marked | null } {
	const gone = x.cls === 'cons_del';
	const alone = (text: string): Marked => ['', text, ''];
	return (
		written(x.t, x.units, x.at, gone ? [] : x.heard) ?? {
			was: alone(gone ? write(x.was.slice(0, 1)).replace('\u0652', '') : write(x.was)),
			heard: gone ? null : alone(write(x.heard)),
		}
	);
}

export const loud = () => prefs.cues !== 'silent';
/** One of the sounds that say whether itqaan is listening. */
export function say(cue: 'start' | 'stop') {
	if (loud()) play([cue]);
}
/** The notices of a listening. listener: the one now following, if any; find: where a word stands in its script, or -1. */
export function noticesOf(o: {
	listener(): Listener | null;
	find(k: AyahKey, w: number): number;
	correct: Telling['correct'];
}): Notices {
	return new Notices({
		wants: () => prefs.cues,
		ping: play,
		afterPings: (ms) => wait(ringing() + ms),
		correct: o.correct,
		silence,
		rested: () => !!o.listener()?.rested,
		inQuestion(k, w) {
			const slip = reciting.now.slipAt(k, w);
			return !!slip && !slip.sound;
		},
		corrected(spans) {
			const found = spans.map(({ k, from, to }): [number, number] => [o.find(k, from), o.find(k, to)]);
			o.listener()?.recall(found.filter(([i]) => i >= 0));
		},
	});
}

/** Keeps the screen on. The browser lets go of it whenever the page is hidden. */
export class Lit {
	#lock: WakeLockSentinel | null = null;
	#wanted = 0;
	on() {
		const mine = ++this.#wanted;
		navigator.wakeLock
			?.request('screen')
			.then((l) => {
				if (mine !== this.#wanted) return void l.release();
				void this.#lock?.release().catch(() => {});
				this.#lock = l;
			})
			.catch(() => {});
	}
	off() {
		this.#wanted++;
		void this.#lock?.release().catch(() => {});
		this.#lock = null;
	}
}
