// Moving through the mushaf: turning, following a look-alike to its page, and coming back.
import { $, $$, clear, wait } from './dom.ts';
import { dismiss } from './menu.svelte.ts';
import { notes } from './notes.svelte.ts';
import { beside, fill, goPage, pageEl, settled } from './pager.ts';
import { refresh } from './session.ts';
import { close, open } from './surface.ts';
import type { AyahKey, Place } from './types.ts';
import { shown, ui } from './ui.svelte.ts';

/** +1 is the next page, to the left */
export function turn(by: 1 | -1) {
	const p = beside(by);
	if (p === null) return;
	close();
	goPage(p, true);
}

const settling = new Set<() => void>();
/** Told when a swipe or a turn has come to rest. */
export const onRest = (f: () => void) => settling.add(f);

const jumps = new Set<() => void>();
/** Told when following a look-alike has revealed an ayah. */
export const onJumped = (f: () => void) => jumps.add(f);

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

export async function jump(r: Place) {
	const s = notes.sel;
	if (!s || !pageEl(r.p)) return;
	const from = { p: Number(s.page.dataset.p), k: s.k, w: s.wi };
	const k = `${r.s}:${r.a}`;
	close();
	await wait(140);
	jumping = true;
	goPage(r.p);
	await fill(r.p);
	jumping = false;
	await wait(60);
	clear('arrive', 'found');
	for (let i = r.at; i < r.at + Math.max(1, r.mid.length); i++)
		$(`.w[data-k="${k}"][data-w="${i}"]`, pageEl(r.p))?.classList.add('arrive');
	if (ui.mode === 'review') {
		shown.add(k);
		refresh();
		for (const f of jumps) f();
	}
	ui.trail = from;
}
/** Goes to a place that was searched for, and points it out: an ayah, or n of its words from i. */
export async function visit(p: number, k?: AyahKey, i = 0, n = Number.POSITIVE_INFINITY) {
	close();
	ui.trail = null;
	clear('arrive', 'found');
	goPage(p);
	if (!k) return;
	await fill(p);
	for (const w of $$(`.w[data-k="${k}"]`, pageEl(p))) {
		const at = Number(w.dataset.w);
		if (at >= i && at < i + n) w.classList.add('arrive', 'found');
	}
}
export async function goBack() {
	const f = ui.trail;
	if (!f) return;
	ui.trail = null;
	clear('arrive');
	goPage(f.p);
	await fill(f.p);
	await wait(80);
	const word = $(`.w[data-k="${f.k}"][data-w="${f.w}"]`, pageEl(f.p));
	if (word) await open(word, 'similar');
}
