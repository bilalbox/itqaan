// What listening in murājaʿah and in Voice mode have in common, besides the microphone: getting ready, how the script sounds, how a
// letter that sounded otherwise is shown, the notices, and keeping the screen on.
import type { Listener, Sound } from '../listen/listener.ts';
import { modelIsOpen, openModel, voice, write } from '../listen/model.svelte.ts';
import { type Marked, written } from '../listen/written.ts';
import { play, ringing, wake } from './cues.ts';
import { pageData } from './data.ts';
import { wait } from './dom.ts';
import { t } from './i18n.ts';
import type { Microphone } from './microphone.ts';
import { Notices, type Telling } from './notices.ts';
import type { Text } from './passage.ts';
import { prefs, save } from './prefs.svelte.ts';
import { prime, silence } from './qari.svelte.ts';
import { reciting } from './reciting.ts';
import type { AyahKey } from './types.ts';
import { showTip } from './ui.svelte.ts';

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

/** How getting ready went. over: it was stopped meanwhile. deaf: no microphone could be had. failed: the model could not. */
export type Readiness = 'ready' | 'over' | 'deaf' | 'failed';
/**
 * From the tap until a recitation can be followed: the microphone, the model, and the end of the listening before this one. To be
 * called in the tap itself, or the browser allows neither the microphone nor sound. What is said before the model is there does not
 * count: it would come all at once, with holes in it where the device was busy.
 */
export async function getReady(
	mic: Microphone,
	{
		qari,
		over,
		loading,
		allowed,
	}: {
		/** may a qari speak in it? */
		qari: boolean;
		over(): boolean;
		/** The model is not there yet, and no download is being told of: the reader is to wait. */
		loading(): void;
		/** The microphone was allowed: from now on the phone may be locked. */
		allowed(): void;
	},
): Promise<Readiness> {
	if (loud() || prefs.repeat) wake();
	if (qari) prime();
	const early = !modelIsOpen();
	if (early) loading();
	try {
		if (!(await mic.open())) return 'over';
	} catch (e) {
		console.warn('listen: microphone', e);
		return over() ? 'over' : 'deaf';
	}
	allowed();
	try {
		const model = openModel((part) => {
			if (over()) return;
			if (part < 1) showTip(t().getting(Math.floor(part * 100)), 20_000);
			else loading();
		});
		await Promise.all([mic.start(), model]);
		await ended(); // the SDK has one take open at a time
	} catch (e) {
		console.warn('listen: getting ready', e);
		return over() ? 'over' : 'failed';
	}
	if (over()) return 'over';
	if (early) mic.keep();
	mic.fresh();
	if (!prefs.listened) {
		prefs.listened = true;
		save();
	}
	return 'ready';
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
	sentBack: Telling['sentBack'];
}): Notices {
	return new Notices({
		wants: () => prefs.cues,
		ping: play,
		afterPings: (ms) => wait(ringing() + ms),
		correct: o.correct,
		sentBack: o.sentBack,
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
