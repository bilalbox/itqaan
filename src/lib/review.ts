// The two ways to be tested: murajaʿah hides every word and gives them back one ayah at a time (after muhaffidh.app); the
// look-alike test hides only the words that are easy to swap.

import { pageData, pageOfAyah } from './data.ts';
import { $, clear, els } from './dom.ts';
import { ended } from './hearing.ts';
import { goHome, openMushaf, openPlan, openUnderVoice } from './home.ts';
import { t } from './i18n.ts';
import { ear, quiet, ready, tellDoubts } from './listen.svelte.ts';
import { plain, questions } from './lookalikes.ts';
import { chooser, dismiss, raiseMenu } from './menu.svelte.ts';
import { notes, select } from './notes.svelte.ts';
import { bring, open as onScreen, pageEl, redraw } from './pager.ts';
import { repaint, tell } from './paint.ts';
import type { Firmness } from './passes.ts';
import { planning } from './planning.svelte.ts';
import { player, stop } from './qari.svelte.ts';
import { before } from './recitation.ts';
import { PROMPT, reciting } from './reciting.ts';
import { endListOf } from './sitting.ts';
import { close, open } from './surface.ts';
import { onTo, turn, visit } from './turn.ts';
import type { Place, WordId } from './types.ts';
import { hideTip, results, showTip, ui } from './ui.svelte.ts';
import { ayat, explain, inSight, point } from './view.ts';
import { voice } from './voice.svelte.ts';
import { weak } from './weak.svelte.ts';

let tipped = false;
let toldOfHold = false;
/** Is the bare page before the reader, and nothing else? A question that comes a moment late does not interrupt. */
const bare = () =>
	ui.mode === 'read' &&
	!document.hidden &&
	!ui.finding &&
	!ui.strip &&
	!ui.parts &&
	!planning.screen &&
	!planning.asking &&
	!voice.open &&
	!chooser.now &&
	!notes.sel &&
	!player.k &&
	!player.prompting &&
	!els.settings.open;
/** route: the pages to go through, if it is begun from the plan */
export function setMode(mode: typeof ui.mode, route: readonly number[] | null = null) {
	change(mode);
	if (mode === 'read') reciting.end({ back: !!reciting.route, free: bare });
	else reciting.begin(route);
	redraw();
}
function change(mode: typeof ui.mode) {
	voice.abandon();
	close();
	quiet();
	stop();
	dismiss();
	ui.mode = mode;
	ui.strip = false;
	hideTip();
	if (mode === 'test') {
		results.clear();
		counted.clear();
		wrong.clear();
	}
	if (mode === 'review') {
		ready();
		if (!tipped) showTip(t().tip, 6000);
		tipped = true;
	}
}
/**
 * Done in murājaʿah. The page is bare at once; when the last words have been judged, what there is to look at is listed. The
 * recitation goes on until then, as the list and its marks are of the one going on.
 */
export async function done() {
	const was = reciting.now;
	if (ear.on !== 'on' && !was.openSlips().length && !was.doubts().length) return setMode('read');
	const back = !!reciting.route;
	const at = performance.now();
	change('read');
	redraw();
	await ended();
	const list = await endListOf(was, (k) => pageData(pageOfAyah(k))).catch(() => null);
	if (reciting.now !== was) return; // another has begun, and this one is over
	const free = bare() && performance.now() - at <= PROMPT;
	if (list && free) return voice.lookBack(list, back);
	reciting.end(free ? { back, free: bare } : undefined);
	if (bare()) tellDoubts(was);
}

// ---------------------------------------------------------------- what is due
/** The line on home and in the settings: first how the last pages went, if that was not said yet, then today. */
export function openToday() {
	if (ui.mode !== 'read') setMode('read');
	if (!planning.asking) planning.ask();
	if (!planning.asking) openPlan(planning.plan ? 'today' : 'setup');
}
/** Murājaʿah over these pages: + leads from one to the next, wherever they are. */
export function recite(pages: number[]) {
	openMushaf();
	setMode('review', pages);
	visit(pages[0]);
}
/** The same without the page, in Voice mode: as many of them as follow one another. */
export function reciteAloud(pages: number[]) {
	const [from] = pages;
	const to = from + pages.findIndex((p, i) => pages[i + 1] !== p + 1);
	openUnderVoice();
	visit(from);
	voice.enter({ unit: 'page', from, to, a0: 1, a1: 1 });
}
/** The reader has said how it went. */
export function keepPasses(firmness: ReadonlyMap<number, Firmness>) {
	const back = planning.back && !ui.finding;
	planning.keep(firmness);
	if (back) goHome();
}

// ---------------------------------------------------------------- murajaʿah
const peeks = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
/** Shows a word for two seconds, then hides it again. */
export function peek(el: HTMLElement) {
	hideTip();
	explain(reciting.now.peek(el.dataset.k!, Number(el.dataset.w)) === 'first');
	const page = el.closest<HTMLElement>('.page')!;
	const show = (on: boolean) => {
		el.classList.toggle('peek', on);
		tell(page, [el.dataset.k!]);
		ui.peeked = on && document.activeElement === el ? (el.ariaLabel ?? '') : '';
	};
	show(true);
	clearTimeout(peeks.get(el));
	peeks.set(
		el,
		setTimeout(() => show(false), 2000),
	);
}
/**
 * + reveals the next ayah, or goes on to the next page when this one is done; − hides the last one. Both only what can be seen: a
 * page that is not drawn yet is waited for, not passed over.
 */
export function step(by: 1 | -1) {
	close();
	dismiss();
	hideTip();
	const ks = inSight();
	if (by > 0) {
		const { route } = reciting;
		// in an open book the page beside one that is due may not be
		const here = route?.filter((p) => onScreen().includes(p));
		const asked = (x: string) => !here?.length || here.includes(pageOfAyah(x));
		const k = ks.filter(asked).find((x) => !reciting.now.isShown(x));
		if (k) {
			reciting.now.recited(k);
			bring($(`.w[data-k="${k}"]`, pageEl(pageOfAyah(k))));
			return;
		}
		if (ks.filter(asked).length < ayat().filter(asked).length) return;
		if (route) {
			const next = reciting.after(onScreen());
			if (!next) return void done();
			onTo(next);
		} else turn(1);
		reciting.now.restart();
	} else {
		const k = ks.findLast(reciting.now.isShown) ?? ks.findLast(reciting.now.isBegun);
		if (!k) return;
		reciting.now.hide([k]);
		if (!toldOfHold && ui.canHide) showTip(t().holdTip, 5000);
		toldOfHold = true;
	}
}
/** − was held: all that can be seen is hidden again, to be recited from the top. What was missed stays marked. */
export function hideAll() {
	close();
	dismiss();
	hideTip();
	toldOfHold = true;
	reciting.now.hide(inSight().filter(reciting.now.isBegun));
}
/** + was held: all that can be seen is shown. That says nothing about whether it is known, and the page stays. */
export function revealAll() {
	close();
	dismiss();
	hideTip();
	toldOfHold = true;
	reciting.now.reveal(inSight());
}
/** an ayah's number was tapped */
export function toggleAyah(k: string) {
	hideTip();
	if (reciting.now.isShown(k)) reciting.now.hide([k]);
	else reciting.now.recited(k);
}
function clearForMenu(el: HTMLElement) {
	close();
	dismiss();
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
	dismiss();
	reciting.now.reveal(ayat().filter((x) => before(x, k) <= 0));
}
export function hideFrom(k: string) {
	dismiss();
	reciting.now.hideFrom(k);
}

// ---------------------------------------------------------------- a possible slip is a question, not a verdict
export async function slipMenu(el: HTMLElement) {
	const k = el.dataset.k!;
	const at = Number(el.dataset.w);
	const find = () => reciting.now.slipAt(k, at) ?? reciting.now.doubtAt(k, at);
	const slip = find();
	if (!slip) return;
	const { v } = await pageData(Number(el.closest<HTMLElement>('.page')!.dataset.p));
	if (find() !== slip || !el.isConnected) return; // put right meanwhile
	const words = v[k].w.slice(slip.from, slip.to + 1);
	const here = words.map((x) => x.t).join(' ');
	if (reciting.now.isHidden(k, at)) reciting.now.uncover(k, at); // a gap: tapping it shows the word
	clearForMenu(el);
	const rule = !!slip.alt && v[k].mt.some((m) => m.i === slip.from);
	raiseMenu({ kind: 'slip', el, slip, here, rule });
}
/** "I said it right" */
export function takeBack() {
	const menu = chooser.now;
	if (menu?.kind !== 'slip') return;
	dismiss();
	reciting.now.takeBack(menu.slip);
}

// ---------------------------------------------------------------- the look-alike test
/** words already marked by a wrong answer in this test: two look-alikes may share one */
const wrong = new Set<string>();
/** and those whose marks have moved in it */
const counted = new Set<WordId>();
const shuffled = <T>(xs: T[]) =>
	xs
		.map((x) => ({ x, at: Math.random() }))
		.sort((a, b) => a.at - b.at)
		.map((o) => o.x);

/** Asks about a word, or shows again how it was answered. */
export async function ask(el: HTMLElement) {
	close();
	dismiss();
	ui.strip = false;
	point(null);
	const s = await select(el);
	const q = questions(s.v).find((x) => x.span.includes(s.wi));
	if (!q) return;
	clear('pressing');
	const words = q.span.map((i) => $(`.w[data-k="${s.k}"][data-w="${i}"]`, s.page)).filter((e) => e !== null);
	for (const e of words) e.classList.add('on');
	const { opts, picked } = results.get(`${s.k}/${q.m.i}`) ?? { opts: shuffled(q.opts), picked: null };
	raiseMenu({ kind: 'ask', k: s.k, el, words, q, opts, picked });
}
/** The word turns green or red. A right answer needs no more said; a wrong one leaves the wordings in view. */
export function answer(r: Place) {
	const menu = chooser.now;
	if (menu?.kind !== 'ask' || menu.picked) return;
	chooser.now = { ...menu, picked: r };
	const right = plain(r) === plain(menu.q.m.here);
	results.set(`${menu.k}/${menu.q.m.i}`, { look: right ? 'kept' : 'wrong', opts: menu.opts, picked: r });
	if (right) weak.gotRight(menu.k, menu.q.span, counted);
	else {
		const fresh = menu.q.span.filter((w) => !wrong.has(`${menu.k}/${w}`));
		for (const w of fresh) wrong.add(`${menu.k}/${w}`);
		explain(weak.missed(menu.k, fresh, counted) === 'first');
	}
	void repaint();
	if (right) dismiss();
}
/** from a menu to the rule that tells the wordings apart */
export function showRule() {
	const el = chooser.now?.el;
	dismiss();
	if (el) void open(el, 'similar');
}
