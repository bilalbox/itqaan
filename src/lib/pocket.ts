// Pocket mode: listening goes on while the phone is locked. Only itqaan's Android app (android/) can do that, with a service that
// lets it keep the microphone: a browser is given silence there and told nothing. How that was found out: research/pocket/README.md.
// Listen needs such a service too: without one Android lets a locked phone finish the ayah it is playing, and not begin the next.

export type PocketAction = 'toggle' | 'prev' | 'next' | 'stop';
export interface PocketState {
	title: string;
	subtitle: string;
	paused: boolean;
	prevLabel: string;
	nextLabel: string;
	pauseLabel: string;
	stopLabel: string;
}

/** what the Android app puts in the page */
interface Shell {
	/** Listening begins, or is over. Says whether it may go on while the phone is locked. */
	listening(on: boolean): boolean;
	/** Listen begins; listening(false) ends this too. Says whether it may go on while the phone is locked. Absent in older wrappers. */
	playing?(): boolean;
	/** Updates the Android lock-screen and notification controls for Voice mode. Absent in older wrappers. */
	controls?(
		title: string,
		subtitle: string,
		paused: boolean,
		prev: string,
		next: string,
		pause: string,
		stop: string,
	): void;
	/** which build of the app this is; the first ones do not say */
	version?(): string;
	/** Fetches the newest app and has Android install it. How it goes comes as itqaan-update events. Absent in older wrappers. */
	update?(): void;
}
const shell = () => (globalThis as { Shell?: Shell }).Shell;
const EVENTS: readonly [string, PocketAction][] = [
	['itqaan-toggle', 'toggle'],
	['itqaan-prev', 'prev'],
	['itqaan-next', 'next'],
	['itqaan-stop', 'stop'],
];

export const appVersion = () => shell()?.version?.() ?? null;

/** always the newest one */
export const APP = 'https://github.com/bilalbox/itqaan/releases/latest/download/itqaan.apk';
/**
 * Is the Android app worth offering: to a browser on Android, or in place of an older app? released: the build there is to
 * download, 0 for none.
 */
export function appOffer(
	released = Number(import.meta.env.VITE_ANDROID_BUILD) || 0,
	agent = navigator.userAgent,
): 'get' | 'update' | null {
	if (!released) return null;
	if (!shell()) return /Android/.test(agent) ? 'get' : null;
	const build = Number(/\((\d+)/.exec(appVersion() ?? '')?.[1] ?? 0); // "0.2 (29972492, 318fbe5)"; the first ones do not say
	return build < released ? 'update' : null;
}

export type AppUpdating = 'asking' | 'declined' | 'failed';
let updating: ((e: Event) => void) | null = null;
/** Has the app update itself, and tells how it goes. False if it is too old to. */
export function updateApp(told: (how: AppUpdating) => void): boolean {
	const app = shell();
	if (!app?.update) return false;
	if (updating) removeEventListener('itqaan-update', updating);
	updating = (e) => told((e as CustomEvent<AppUpdating>).detail);
	addEventListener('itqaan-update', updating);
	app.update();
	return true;
}
/** Can this app update itself? */
export const updatesItself = () => !!shell()?.update;
/** Is this an app that lets a locked phone cut Listen off after an ayah? */
export const cutsListen = () => !!shell() && !shell()?.playing;

let listeners: [string, () => void][] = [];
let carries = false;
/** may what is going on, listening or Listen, go on while the page cannot be seen? */
export const inPocket = () => carries;

function hear(to: [string, () => void][]) {
	for (const [event, f] of listeners) removeEventListener(event, f);
	listeners = to;
	for (const [event, f] of to) addEventListener(event, f);
}
/**
 * Listening begins. To be called while the page is on screen, once the microphone may be used: Android allows it at no other time.
 * onStop: Stop was pressed in the notification.
 */
export function begin(onStop: () => void) {
	end();
	carries = shell()?.listening(true) === true;
	if (carries) hear([['itqaan-stop', onStop]]);
}
/** The same for Voice mode, whose notification has more to press. Also goes on after pause(): a locked phone may not begin anew. */
export function beginVoice(onAction: (action: PocketAction) => void) {
	carries ||= shell()?.listening(true) === true;
	if (carries) hear(EVENTS.map(([event, action]) => [event, () => onAction(action)]));
}
/** The same for Listen, which needs no microphone. To be called while the page is on screen. */
export function beginListen(onAction: (action: PocketAction) => void) {
	carries ||= shell()?.playing?.() === true;
	if (carries) hear(EVENTS.map(([event, action]) => [event, () => onAction(action)]));
}
/** Voice mode is paused: the controls stay, to go on from a locked phone. An app too old to show them stops instead. */
export function pause() {
	if (!shell()?.controls) end();
}
/** Updates the Android lock-screen and notification controls of Voice mode. */
export function updateControls(state: PocketState) {
	if (!carries) return;
	shell()?.controls?.(
		state.title,
		state.subtitle,
		state.paused,
		state.prevLabel,
		state.nextLabel,
		state.pauseLabel,
		state.stopLabel,
	);
}
export function end() {
	hear([]);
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
