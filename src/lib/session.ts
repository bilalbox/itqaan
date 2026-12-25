// What is hidden, revealed and missed while reciting. review.ts drives it by hand, listen.svelte.ts by ear.
import { $$, els } from './dom.ts';
import { t } from './i18n.ts';
import { open } from './pager.ts';
import { repaint } from './paint.ts';
import { prefs } from './prefs.svelte.ts';
import type { AyahKey } from './types.ts';
import { checks, said, shown, showTip, ui } from './ui.svelte.ts';
import { weak } from './weak.svelte.ts';

/** sorts ayat as the mushaf does */
export function before(a: AyahKey, b: AyahKey): number {
	const [s, x] = a.split(':').map(Number);
	const [q, y] = b.split(':').map(Number);
	return s - q || x - y;
}
/** the ayat on screen, in reading order */
export const ayat = (): AyahKey[] => [
	...new Set(
		open().flatMap((p) => $$(`.page[data-p="${p}"] .w[data-k]`, els.mushaf).map((w) => w.dataset.k!)),
	),
];

/** Draws what changed. */
export function refresh() {
	void repaint();
	ui.canHide = ui.mode === 'review' && ayat().some((k) => shown.has(k));
}

let since = 0; // when the ayah now being recited was begun
export const restart = () => {
	since = performance.now();
};
export function newSession() {
	weak.newSession();
	restart();
}
export function missed(k: AyahKey, ws: number[]) {
	const what = weak.missed(k, ws);
	if (what === 'no') return;
	void repaint();
	if (what === 'first' && prefs.marks) showTip(t().weakTip, 3500);
}
export function gotRight(k: AyahKey, ws: number[]) {
	if (weak.gotRight(k, ws)) void repaint();
}
/** An ayah was revealed. It counts as recited if there was time to say it, not when it was tapped straight through. */
export function recited(k: AyahKey) {
	const ws = $$(`.w[data-k="${k}"]:not(.end)`, els.mushaf).map((w) => Number(w.dataset.w));
	if (performance.now() - since > ws.length * 250) gotRight(k, ws);
	restart();
}
/** Hides an ayah again: a new attempt. */
export function hide(k: AyahKey) {
	shown.delete(k);
	for (const kept of [said, checks])
		for (const id of kept.keys()) if (id.startsWith(`${k}/`)) kept.delete(id);
	weak.again(k);
	restart();
}
