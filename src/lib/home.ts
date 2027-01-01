// Home, which is the search, the mushaf opened from it, and Voice mode over the mushaf. In the browser's history each stands on top
// of the one before, so that the back button or gesture leads from one to the other, and from home out of itqaan. The screens of the
// review plan stand on home too, one at a time, and the mushaf takes their place when it is opened from them. Opened from the settings
// over the mushaf they stand on the mushaf, and lead back to it.
import { flushSync } from 'svelte';
import { $, els } from './dom.ts';
import { quiet } from './listen.svelte.ts';
import { dismiss } from './menu.svelte.ts';
import { type PlanScreen, planning } from './planning.svelte.ts';
import { prefs, save } from './prefs.svelte.ts';
import { stop } from './qari.svelte.ts';
import { close } from './surface.ts';
import { hideTip, ui } from './ui.svelte.ts';
import { voice } from './voice.svelte.ts';

type Place = 'home' | 'plan' | 'mushaf' | 'voice';
const place = (): Place | undefined => history.state?.place;
/** a screen of the plan that stands on the mushaf */
const onMushaf = () => place() === 'plan' && history.state.over === true;
/** how many places the one before the reader stands on */
const height = () =>
	place() === 'voice' || onMushaf() ? 2 : place() === 'mushaf' || place() === 'plan' ? 1 : 0;
/** and how many it did before back or forward was pressed */
let stood = height();
function put(state: object) {
	history.replaceState(state, '');
	stood = height();
}
function lay(state: object) {
	history.pushState(state, '');
	stood = height();
}

function show(home: boolean) {
	planning.screen = place() === 'plan' ? history.state.screen : null;
	if (home) {
		planning.look();
		voice.abandon();
		close();
		dismiss();
		hideTip();
		quiet();
		stop();
		els.settings.close();
	}
	ui.strip = false;
	ui.parts = null;
	ui.finding = home;
	prefs.home = home;
	save();
}

/** Puts home under a mushaf that was opened straight away. */
function layHome() {
	if (place()) return;
	put({ place: 'home' });
	lay({ place: 'mushaf' });
}
const TOUCHED = ['keydown', 'mousedown', 'pointerup', 'touchend'] as const;

/** Voice mode is opened, or begun again after back has ended a sitting: back is to lead out of it, not past it. */
export function layVoice() {
	layHome();
	if (place() !== 'voice') lay({ place: 'voice' });
}
/** Voice mode is closed by other means than back. */
export function liftVoice() {
	if (place() !== 'voice') return;
	lifting = true;
	history.back();
}
/** going back was not the reader's doing, and does not put away what they are asked */
let lifting = false;
/** on the way to where the reader was when they were asked */
let returning = false;
/** Back or forward was pressed. */
function moved() {
	const at = place();
	const by = stood - height();
	stood = height();
	if (returning) {
		returning = false;
		return;
	}
	if (planning.asking && !lifting) {
		planning.later();
		// back puts away the question and nothing under it, as Escape does
		if (by) {
			returning = true;
			history.go(by);
			return;
		}
	}
	lifting = false;
	if (at === 'voice') {
		if (!voice.open) voice.enter();
	} else if (at === 'mushaf') {
		if (voice.open) voice.stepOut();
		else show(false);
	} else show(true);
}

/** Opens itqaan where the reader left it. */
export function arrive() {
	const off = new AbortController();
	const { signal } = off;
	if (!place() && prefs.home) put({ place: 'home' });
	stood = height();
	show(place() ? place() === 'home' || place() === 'plan' : prefs.home);
	liftVoice(); // loaded again in Voice mode, which is not kept
	// not before the first touch or key: browsers skip, or never keep, what a page adds to the history by itself
	for (const name of TOUCHED)
		addEventListener(
			name,
			() => {
				if (navigator.userActivation?.hasBeenActive ?? true) layHome();
			},
			{ capture: true, passive: true, signal },
		);
	addEventListener('popstate', moved, { signal });
	return () => off.abort();
}
/** The mushaf is always opened from home: going there is going back. */
export function goHome(wanted: typeof ui.wanted = null) {
	layHome();
	ui.wanted = wanted;
	if (wanted === 'typing') {
		// at once, and not when the history has gone back: an iPhone raises its keyboard only within the tap
		show(true);
		flushSync();
		$('input', els.find)?.focus();
	}
	history.go(place() === 'voice' ? -2 : -1);
}
export function openMushaf() {
	if (onMushaf()) history.back();
	else if (place() === 'plan') put({ place: 'mushaf' });
	else if (place() !== 'mushaf') lay({ place: 'mushaf' });
	show(false);
	planning.screen = null; // going back takes a moment
}
/** The mushaf, for Voice mode to be opened over it at once. */
export function openUnderVoice() {
	if (!onMushaf()) return openMushaf();
	put({ place: 'voice' });
	show(false);
}
/** A screen of the review plan, from home, from the mushaf, or from another of them. */
export function openPlan(screen: PlanScreen) {
	if (place() === 'plan') put({ ...history.state, screen });
	else {
		if (ui.finding && !place()) put({ place: 'home' });
		layHome();
		lay({ place: 'plan', screen, over: !ui.finding });
		close();
		dismiss();
		hideTip();
		quiet();
		stop();
	}
	planning.look();
	planning.screen = screen;
}
export function closePlan() {
	if (place() === 'plan') history.back();
}
