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

/** Night and tajwid both change which font a page is drawn with. */
export function applyTheme() {
	document.documentElement.dataset.theme = prefs.theme;
	const paper = dark() ? '#111413' : '#fffdf6';
	document.querySelector('meta[name=theme-color]')?.setAttribute('content', paper);
	close();
	redraw();
}
export function setTheme(theme: typeof prefs.theme) {
	prefs.theme = theme;
	save();
	applyTheme();
}
