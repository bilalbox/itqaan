// Three places: home, which is the search, the mushaf opened from it, and Voice mode over the mushaf. In the browser's history each
// stands on top of the one before, so that the back button or gesture leads from one to the other, and from home out of itqaan.
import { els } from './dom.ts';
import { quiet } from './listen.svelte.ts';
import { dismiss } from './menu.svelte.ts';
import { prefs, save } from './prefs.svelte.ts';
import { stop } from './qari.svelte.ts';
import { close } from './surface.ts';
import { hideTip, ui } from './ui.svelte.ts';
import { voice } from './voice.svelte.ts';

type Place = 'home' | 'mushaf' | 'voice';
const place = (): Place | undefined => history.state?.place;

function show(home: boolean) {
	if (home) {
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
	if (place() === 'voice') history.back();
}
/** Back or forward was pressed. */
function moved() {
	const at = place();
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
	show(place() ? place() === 'home' : prefs.home);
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
	if (place() !== 'mushaf') history.pushState({ place: 'mushaf' }, '');
	show(false);
}
