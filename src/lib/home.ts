// Two places: home, which is the search, and the mushaf opened from it. In the browser's history the mushaf stands on top
// of home, so that the back button or gesture leads from one to the other, and from home out of itqaan.
import { els } from './dom.ts';
import { quiet } from './listen.svelte.ts';
import { dismiss } from './menu.svelte.ts';
import { prefs, save } from './prefs.svelte.ts';
import { stop } from './qari.svelte.ts';
import { close } from './surface.ts';
import { hideTip, ui } from './ui.svelte.ts';

type Place = 'home' | 'mushaf';
const place = (): Place | undefined => history.state?.place;

function show(home: boolean) {
	if (home) {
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

/** Opens itqaan where the reader left it. */
export function arrive() {
	const off = new AbortController();
	const { signal } = off;
	if (!place() && prefs.home) history.replaceState({ place: 'home' }, '');
	show(place() ? place() === 'home' : prefs.home);
	// not before the first touch or key: browsers skip, or never keep, what a page adds to the history by itself
	for (const name of TOUCHED)
		addEventListener(
			name,
			() => {
				if (navigator.userActivation?.hasBeenActive ?? true) layHome();
			},
			{ capture: true, passive: true, signal },
		);
	addEventListener('popstate', () => show(place() !== 'mushaf'), { signal });
	return () => off.abort();
}
/** The mushaf is always opened from home: going there is going back. */
export function goHome() {
	layHome();
	history.back();
}
export function openMushaf() {
	if (place() !== 'mushaf') history.pushState({ place: 'mushaf' }, '');
	show(false);
}
