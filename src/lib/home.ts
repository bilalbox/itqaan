// Home, which is the search, the mushaf opened from it, and Voice mode over the mushaf. In the browser's history each stands on top
// of the one before, so that the back button or gesture leads from one to the other, and from home out of itqaan. The screens of the
// review plan stand on home too, one at a time, and the mushaf takes their place when it is opened from them. Opened from the settings
// over the mushaf they stand on the mushaf, and lead back to it.
import { els } from './dom.ts';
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
	ui.finding = home;
	prefs.home = home;
	save();
}

/** Puts home under a mushaf that was opened straight away. */
function layHome() {
	if (place()) return;
	history.replaceState({ place: 'home' }, '');
	history.pushState({ place: 'mushaf' }, '');
}
const TOUCHED = ['keydown', 'mousedown', 'pointerup', 'touchend'] as const;

/** Voice mode is opened, or begun again after back has ended a sitting: back is to lead out of it, not past it. */
export function layVoice() {
	layHome();
	if (place() !== 'voice') history.pushState({ place: 'voice' }, '');
}
/** Voice mode is closed by other means than back. */
export function liftVoice() {
	if (place() !== 'voice') return;
	lifting = true;
	history.back();
}
/** going back was not the reader's doing, and does not put away what they are asked */
let lifting = false;
/** Back or forward was pressed. */
function moved() {
	const at = place();
	if (planning.asking && !lifting) planning.later();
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
	if (!place() && prefs.home) history.replaceState({ place: 'home' }, '');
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
export function goHome() {
	layHome();
	history.go(place() === 'voice' ? -2 : -1);
}
export function openMushaf() {
	if (onMushaf()) history.back();
	else if (place() === 'plan') history.replaceState({ place: 'mushaf' }, '');
	else if (place() !== 'mushaf') history.pushState({ place: 'mushaf' }, '');
	show(false);
	planning.screen = null; // going back takes a moment
}
/** The mushaf, for Voice mode to be opened over it at once. */
export function openUnderVoice() {
	if (!onMushaf()) return openMushaf();
	history.replaceState({ place: 'voice' }, '');
	show(false);
}
/** A screen of the review plan, from home, from the mushaf, or from another of them. */
export function openPlan(screen: PlanScreen) {
	if (place() === 'plan') history.replaceState({ ...history.state, screen }, '');
	else {
		if (ui.finding && !place()) history.replaceState({ place: 'home' }, '');
		layHome();
		history.pushState({ place: 'plan', screen, over: !ui.finding }, '');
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
