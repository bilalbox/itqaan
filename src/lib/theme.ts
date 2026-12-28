import type { Ink } from './data.ts';
import { redraw } from './pager.ts';
import { prefs, save } from './prefs.svelte.ts';
import { close } from './surface.ts';
import { recolours } from './tajwid.ts';
import { ui } from './ui.svelte.ts';

const night = matchMedia('(prefers-color-scheme:dark)');
export const dark = () => (prefs.theme || (night.matches ? 'dark' : 'light')) === 'dark';
export const onNight = (f: () => void) => night.addEventListener('change', () => prefs.theme || f());

export let canShade = true;
export async function probe() {
	canShade = await recolours();
}
/** Tajwid colours give words away, so a test is always plain. */
export function ink(): Ink {
	if (!prefs.tajwid || ui.mode === 'test') return 'P';
	if (!dark()) return 'T';
	return canShade ? 'N' : 'P';
}

/** What fills the screen, by day and by night: the browser's own edges are given the same colour. The rest are Voice mode's (Voice.svelte). */
const SCREENS = {
	paper: ['#fffdf6', '#111413'],
	still: ['#dfe3dd', '#070908'],
	you: ['#0a6a5c', '#0b3f37'],
	qari: ['#4347a8', '#292c66'],
	lost: ['#a3261b', '#6d1b13'],
} as const;
export type Screen = keyof typeof SCREENS;
let screen: Screen = 'paper';
export function edge(of = screen) {
	screen = of;
	document.querySelector('meta[name=theme-color]')?.setAttribute('content', SCREENS[of][dark() ? 1 : 0]);
}

/** Night and tajwid both change which font a page is drawn with. */
export function applyTheme() {
	document.documentElement.dataset.theme = prefs.theme;
	edge();
	close();
	redraw();
}
export function setTheme(theme: typeof prefs.theme) {
	prefs.theme = theme;
	save();
	applyTheme();
}
