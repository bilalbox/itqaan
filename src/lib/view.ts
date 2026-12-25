// What the screen does about a recitation: which ayat are on it, drawing what changed, and saying so.
import { $$, els } from './dom.ts';
import { t } from './i18n.ts';
import { open } from './pager.ts';
import { repaint } from './paint.ts';
import { prefs } from './prefs.svelte.ts';
import { recitation } from './recitation.ts';
import type { AyahKey } from './types.ts';
import { showTip, ui } from './ui.svelte.ts';

/** the ayat on screen, in reading order */
export const ayat = (): AyahKey[] => [
	...new Set(
		open().flatMap((p) => $$(`.page[data-p="${p}"] .w[data-k]`, els.mushaf).map((w) => w.dataset.k!)),
	),
];

/** Draws what changed. */
export function refresh() {
	void repaint();
	ui.canHide = ui.mode === 'review' && ayat().some(recitation.isShown);
}
recitation.onChange(refresh);

/** The first word ever marked is explained. */
export function explain(first: boolean) {
	if (first && prefs.marks) showTip(t().weakTip, 3500);
}
