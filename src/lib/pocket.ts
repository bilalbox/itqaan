// Pocket mode: listening goes on while the phone is locked. Only itqaan's Android app (android/) can do that, with a service that
// lets it keep the microphone: a browser is given silence there and told nothing. How that was found out: research/pocket/README.md.

/** what the Android app puts in the page */
interface Shell {
	/** Listening begins, or is over. Says whether it may go on while the phone is locked. */
	listening(on: boolean): boolean;
	/** which build of the app this is; the first ones do not say */
	version?(): string;
}
const shell = () => (globalThis as { Shell?: Shell }).Shell;
const STOP = 'itqaan-stop'; // the app sends it to the page when Stop is pressed in the notification

export const appVersion = () => shell()?.version?.() ?? null;

let stop: (() => void) | null = null;
let carries = false;
/** may listening go on while the page cannot be seen? */
export const inPocket = () => carries;

/** To be called while the page is on screen, once the microphone may be used: Android allows it at no other time. */
export function begin(onStop: () => void) {
	end();
	carries = shell()?.listening(true) === true;
	if (!carries) return;
	stop = onStop;
	addEventListener(STOP, stop);
}
export function end() {
	if (stop) removeEventListener(STOP, stop);
	stop = null;
	carries = false;
	shell()?.listening(false);
}

const GONE = 5; // seconds: some headsets go quite silent in a pause
/**
 * Is there a microphone at the other end? One that was taken away, by a call or by Android, goes on giving sound that is nothing but
 * zeros, or gives none. To a reader who cannot see the screen that would pass for being listened to.
 */
export class Lifeline {
	#zeros = 0;
	#last: number;
	#gone = false;
	constructor(now: number) {
		this.#last = now;
	}
	/** A block of sound arrived, this many seconds long. dead: only zeros. Says what changed, if anything. */
	hears(dead: boolean, seconds: number, now: number): 'gone' | 'back' | null {
		this.#last = now;
		this.#zeros = dead ? this.#zeros + seconds : 0;
		return this.#is(dead ? this.#gone || this.#zeros >= GONE : false);
	}
	/** Asked now and then, for when nothing arrives at all. */
	still(now: number): 'gone' | null {
		return now - this.#last >= GONE * 1000 && this.#is(true) ? 'gone' : null;
	}
	#is(gone: boolean) {
		if (gone === this.#gone) return null;
		this.#gone = gone;
		return gone ? 'gone' : 'back';
	}
}
