// The reader's place on the page, for a keyboard or a screen reader: one word at a time can be reached and pressed. The arrows lead from
// word to word only for whoever uses Tab; for all others they turn the page.
import { toward } from './aloud.ts';
import { $, $$ } from './dom.ts';
import { beside, bring, onPages, open, pageEl } from './pager.ts';
import { named, unnamed } from './paint.ts';
import { turn } from './turn.ts';
import { ui } from './ui.svelte.ts';

const WORDS = '.w:not(.deco)';
let at: HTMLElement | null = null;
/** the reader went to it; otherwise it is only the first there is so far, and one before it may still be drawn */
let chosen = false;
/** the word had the focus last: it may have been taken away since, with its page */
let held = false;
/** the focus was on a page that is not drawn yet */
let awaited = false;
/** the page is come into from its end */
let backward = false;

function put(el: HTMLElement) {
	if (at && at !== el) unnamed(at);
	at = el;
	named(el);
}
const nowhere = () => document.activeElement === document.body;
/** Back to the page, for whoever goes by keyboard, when what had the focus was put away. */
export function regain(from?: HTMLElement) {
	const now = document.activeElement as HTMLElement | null;
	if (from?.contains(now)) now!.blur(); // it is still fading away, and keeps the focus until it has
	if (ui.walking && nowhere()) land();
}

/** Puts the focus on a word, or on the one it was last on. */
export function land(el: HTMLElement | null = at) {
	if (!el?.isConnected || !el.matches(WORDS)) return;
	const old = at;
	at = el;
	chosen = true;
	named(el);
	el.focus({ preventScroll: true });
	if (old && old !== el) unnamed(old);
}
/** Goes along to a word that is pointed out, if the reader was on the page. */
export function follow(k: string, w: number) {
	const el = $(`.w[data-k="${k}"][data-w="${w}"]`, pageEl(open()[0])?.parentElement ?? document);
	if (!el) return;
	if (at && document.activeElement === at) return land(el);
	put(el);
	chosen = true;
}

/** Something was drawn, or other pages are open. */
function look() {
	const pages = open().map(pageEl);
	if (chosen && at?.isConnected && pages.includes(at.closest<HTMLElement>('.page')!)) return named(at);
	const mine = awaited || (!!at && (document.activeElement === at || (held && nowhere())));
	const words = pages.flatMap((p) => (p ? $$(WORDS, p) : []));
	const kept = chosen ? at?.dataset : undefined; // drawn again
	const same = kept && words.find((w) => w.dataset.k === kept.k && w.dataset.w === kept.w);
	const el = same ?? words.at(backward ? -1 : 0);
	awaited = mine && !el;
	if (!el) return;
	backward = false;
	if (mine) return land(el);
	put(el);
	chosen = false;
}

function go(key: string) {
	const lines = open().flatMap((p) => $$('.l', pageEl(p)).filter((l) => $(WORDS, l)));
	const words = lines.flatMap((l) => $$(WORDS, l));
	const stands = words.map((w) => {
		const r = w.getBoundingClientRect();
		return { line: lines.indexOf(w.closest<HTMLElement>('.l')!), x: r.left + r.width / 2 };
	});
	const i = toward(key, stands, words.indexOf(at!));
	if (i !== null) {
		land(words[i]);
		bring(words[i]);
		return;
	}
	onward(key === 'ArrowLeft' || key === 'ArrowDown' ? 1 : -1);
}
/** To the page beside this one, and into it from the side it is come from. */
function onward(by: 1 | -1) {
	if (beside(by) === null) return;
	backward = by < 0;
	turn(by);
}

/** press: what a word does when it is pressed */
export function walks(mushaf: HTMLElement, press: (el: HTMLElement) => void) {
	const off = new AbortController();
	const { signal } = off;
	onPages(look);
	addEventListener(
		'keydown',
		(e) => {
			if (e.key === 'Tab') ui.walking = true;
		},
		{ capture: true, signal },
	);
	addEventListener(
		'pointerdown',
		() => {
			ui.walking = false;
		},
		{ capture: true, signal },
	);
	document.addEventListener(
		'focusin',
		(e) => {
			held = e.target === at;
			chosen ||= held;
		},
		{ signal },
	);
	mushaf.addEventListener(
		'keydown',
		(e) => {
			if (e.target !== at || !at || e.ctrlKey || e.metaKey || e.altKey) return;
			const { key } = e;
			if (key === 'Enter' || (key === ' ' && ui.mode !== 'review')) press(at);
			else if (key === 'PageDown' || key === 'PageUp') turn(key === 'PageDown' ? 1 : -1);
			else if (ui.walking && (/^Arrow/.test(key) || key === 'Home' || key === 'End')) go(key);
			else return;
			e.preventDefault();
			e.stopPropagation();
		},
		{ signal },
	);
	return () => off.abort();
}
