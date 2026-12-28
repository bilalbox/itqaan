// Moving through the mushaf: turning, following a look-alike to its page, and coming back.
import { $, wait } from './dom.ts';
import { dismiss } from './menu.svelte.ts';
import { notes } from './notes.svelte.ts';
import { beside, fill, goPage, pageEl, settled, open as shown } from './pager.ts';
import { recitation } from './recitation.ts';
import { close, open } from './surface.ts';
import type { AyahKey, Place } from './types.ts';
import { ui } from './ui.svelte.ts';
import { point } from './view.ts';

/** +1 is the next page, to the left */
export function turn(by: 1 | -1) {
	const p = beside(by);
	if (p === null) return;
	close();
	goPage(p, true);
}

/** To a page that may be far off: turned to if it is the next one, and gone to otherwise. */
export function onTo(p: number) {
	close();
	const next = beside(1);
	if (next !== null && p >= next && p < next + shown().length) turn(1);
	else goPage(p);
}

const settling = new Set<() => void>();
/** Told when a swipe or a turn has come to rest. */
export const onRest = (f: () => void) => settling.add(f);

let jumping = false;
let timer: ReturnType<typeof setTimeout>;
export function onScroll() {
	clearTimeout(timer);
	timer = setTimeout(() => {
		settled();
		for (const f of settling) f();
	}, 90);
	if (!jumping) close();
	ui.strip = false;
	dismiss();
}

/** To the page p, and resolved once its words are there to be pointed at or pressed. */
function go(p: number): Promise<void> {
	goPage(p);
	return fill(p);
}

/** Follows a look-alike to its page, remembering the way back. */
export async function jump(r: Place) {
	const s = notes.sel;
	if (!s || !pageEl(r.p)) return;
	const from = { p: Number(s.page.dataset.p), k: s.k, w: s.wi };
	const k = `${r.s}:${r.a}`;
	close();
	await wait(140);
	jumping = true;
	await go(r.p);
	jumping = false;
	point({ k, from: r.at, to: r.at + Math.max(1, r.mid.length) });
	if (ui.mode === 'review') recitation.reveal([k]);
	ui.trail = from;
}
/** Goes to a place that was searched for, and points it out: an ayah, or n of its words from i. */
export function visit(p: number, k?: AyahKey, i = 0, n = Number.POSITIVE_INFINITY) {
	close();
	ui.trail = null;
	point(k ? { k, from: i, to: i + n, found: true } : null);
	void go(p);
}
export async function goBack() {
	const f = ui.trail;
	if (!f) return;
	ui.trail = null;
	point(null);
	await go(f.p);
	await wait(80);
	const word = $(`.w[data-k="${f.k}"][data-w="${f.w}"]`, pageEl(f.p));
	if (word) await open(word, 'similar');
}
