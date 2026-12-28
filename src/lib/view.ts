// What the screen does about a recitation: which ayat are on it, drawing what changed, and saying so.
import { ayatOf, pageOfAyah } from './data.ts';
import { $, $$, els } from './dom.ts';
import { t } from './i18n.ts';
import { bring, isDrawn, open, pageEl } from './pager.ts';
import { paintWords, repaint, tell } from './paint.ts';
import { prefs } from './prefs.svelte.ts';
import { reciting } from './reciting.ts';
import type { AyahKey } from './types.ts';
import { type Arrival, pointed, showTip, ui } from './ui.svelte.ts';

/** the ayat of the pages on screen, in reading order, also of one that is not drawn yet */
export const ayat = (): AyahKey[] => open().flatMap((p) => ayatOf(p));
/** those of them that can be seen */
export const inSight = (): AyahKey[] =>
	open()
		.filter(isDrawn)
		.flatMap((p) => ayatOf(p));

/** Draws what changed: only the ayat named, if any are, as this comes with every word that is heard. */
export function refresh(ks?: Iterable<AyahKey>) {
	if (!ks || ui.mode === 'test') void repaint();
	else
		for (const k of ks) {
			const p = pageOfAyah(k); // an ayah is on one page
			if (!isDrawn(p)) continue;
			paintWords($$(`.w[data-k="${k}"]`, pageEl(p)));
			tell(pageEl(p)!, [k]);
		}
	ui.canHide = ui.mode === 'review' && inSight().some(reciting.now.isShown);
}
reciting.onChange(refresh);

/** Points out words until something else is pointed out, or nothing (null). */
export function point(at: Arrival | null) {
	if (!at && !pointed.at) return;
	pointed.at = at;
	void repaint().then(() => at && bring($('.w.arrive', els.mushaf)));
}

/** The first word ever marked is explained. */
export function explain(first: boolean) {
	if (first && prefs.marks) showTip(t().weakTip, 3500);
}
