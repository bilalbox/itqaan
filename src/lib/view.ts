// What the screen does about a recitation: which ayat are on it, drawing what changed, and saying so.
import { ayatOf } from './data.ts';
import { t } from './i18n.ts';
import { isDrawn, open } from './pager.ts';
import { repaint } from './paint.ts';
import { prefs } from './prefs.svelte.ts';
import { recitation } from './recitation.ts';
import type { AyahKey } from './types.ts';
import { type Arrival, pointed, showTip, ui } from './ui.svelte.ts';

/** the ayat of the pages on screen, in reading order, also of one that is not drawn yet */
export const ayat = (): AyahKey[] => open().flatMap((p) => ayatOf(p));
/** those of them that can be seen */
export const inSight = (): AyahKey[] =>
	open()
		.filter(isDrawn)
		.flatMap((p) => ayatOf(p));

/** Draws what changed. */
export function refresh() {
	void repaint();
	ui.canHide = ui.mode === 'review' && inSight().some(recitation.isShown);
}
recitation.onChange(refresh);

/** Points out words until something else is pointed out, or nothing (null). */
export function point(at: Arrival | null) {
	if (!at && !pointed.at) return;
	pointed.at = at;
	void repaint();
}

/** The first word ever marked is explained. */
export function explain(first: boolean) {
	if (first && prefs.marks) showTip(t().weakTip, 3500);
}
