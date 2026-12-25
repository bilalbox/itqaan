// The two ways to be tested: murajaʿah hides every word and gives them back one ayah at a time (after muhaffidh.app); the
// look-alike test hides only the words that are easy to swap.

import { rest, useLab } from '../listen/lab.svelte.ts';
import { $, clear, wait } from './dom.ts';
import { t } from './i18n.ts';
import { quiet, seek } from './listen.svelte.ts';
import { plain, questions } from './lookalikes.ts';
import { chooser, dismiss, raiseMenu } from './menu.svelte.ts';
import { select } from './notes.svelte.ts';
import { redraw } from './pager.ts';
import { ayat, before, gotRight, hide, missed, newSession, recited, refresh, restart } from './session.ts';
import { close, open } from './surface.ts';
import { turn } from './turn.ts';
import type { Place } from './types.ts';
import { checks, hideTip, results, said, shown, showTip, ui } from './ui.svelte.ts';
import { weak } from './weak.svelte.ts';

let tipped = false;
export function setMode(mode: typeof ui.mode) {
	close();
	quiet();
	dismiss();
	rest();
	shown.clear();
	said.clear();
	checks.clear();
	ui.mode = mode;
	ui.strip = false;
	hideTip();
	if (mode !== 'read') newSession();
	if (mode === 'test') results.clear();
	if (mode === 'review') {
		void useLab();
		if (!tipped) showTip(t().tip, 6000);
		tipped = true;
	}
	refresh();
	redraw();
}

// ---------------------------------------------------------------- murajaʿah
const peeks = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
/** Shows a word for two seconds, then hides it again. */
export function peek(el: HTMLElement) {
	hideTip();
	missed(el.dataset.k!, [Number(el.dataset.w)]);
	el.classList.add('peek');
	clearTimeout(peeks.get(el));
	peeks.set(
		el,
		setTimeout(() => el.classList.remove('peek'), 2000),
	);
}
/** + reveals the next ayah, or goes on to the next page when this one is done; − hides the last one. */
export function step(by: 1 | -1) {
	close();
	dismiss();
	hideTip();
	const ks = ayat();
	setTimeout(seek);
	if (by > 0) {
		const k = ks.find((x) => !shown.has(x));
		if (!k) {
			turn(1);
			restart();
			return;
		}
		shown.add(k);
		recited(k);
	} else {
		const k = ks.findLast((x) => shown.has(x));
		if (!k) return;
		hide(k);
	}
	refresh();
}
/** an ayah's number was tapped */
export function toggleAyah(k: string) {
	if (shown.has(k)) hide(k);
	else {
		shown.add(k);
		recited(k);
	}
	hideTip();
	refresh();
	seek();
}
function clearForMenu(el: HTMLElement) {
	close();
	ui.strip = false;
	hideTip();
	clear('pressing');
	el.classList.add('on');
}
export function revealMenu(el: HTMLElement) {
	clearForMenu(el);
	raiseMenu({ kind: 'reveal', k: el.dataset.k!, el });
}
export function revealTo(k: string) {
	for (const x of ayat()) if (before(x, k) <= 0) shown.add(x);
	afterMenu();
}
export function hideFrom(k: string) {
	for (const x of [...shown]) if (before(x, k) >= 0) hide(x);
	afterMenu();
}
function afterMenu() {
	restart();
	dismiss();
	refresh();
	seek();
}

// ---------------------------------------------------------------- a possible slip is a question, not a verdict
export function checkMenu(el: HTMLElement) {
	const id = `${el.dataset.k}/${el.dataset.w}`;
	const check = checks.get(id);
	if (!check) return;
	clearForMenu(el);
	raiseMenu({ kind: 'check', id, el, check });
}
/** "I said it right": as if it was never marked */
export function takeBack() {
	const menu = chooser.now;
	if (menu?.kind !== 'check') return;
	dismiss();
	for (const { id, mark, tried } of menu.check.prev) {
		checks.delete(id);
		if (tried) continue;
		weak.set(id, mark);
		weak.tried.delete(id);
	}
	weak.keep();
	refresh();
}

// ---------------------------------------------------------------- the look-alike test
const shuffled = <T>(xs: T[]) =>
	xs
		.map((x) => ({ x, at: Math.random() }))
		.sort((a, b) => a.at - b.at)
		.map((o) => o.x);

export async function ask(el: HTMLElement) {
	close();
	dismiss();
	ui.strip = false;
	clear('arrive');
	const s = await select(el);
	const q = questions(s.v).find((x) => x.span.includes(s.wi));
	if (!q) return;
	clear('pressing');
	const words = q.span.map((i) => $(`.w[data-k="${s.k}"][data-w="${i}"]`, s.page)).filter((e) => e !== null);
	for (const e of words) e.classList.add('on');
	raiseMenu({ kind: 'ask', k: s.k, el, words, q, opts: shuffled(q.opts), picked: null });
}
export async function answer(r: Place) {
	const menu = chooser.now;
	if (menu?.kind !== 'ask' || menu.picked) return;
	menu.picked = r;
	const right = plain(r) === plain(menu.q.m.here);
	const look = right ? 'kept' : 'slip';
	results.set(`${menu.k}/${menu.q.m.i}`, look);
	(right ? gotRight : missed)(menu.k, menu.q.span);
	for (const e of menu.words) {
		e.classList.remove('mask');
		e.classList.add(look);
	}
	if (!right) return;
	await wait(650);
	if (chooser.now?.el === menu.el) dismiss();
}
/** from a menu to the rule that tells the wordings apart */
export function showRule() {
	const el = chooser.now?.el;
	dismiss();
	if (el) void open(el, 'similar');
}
