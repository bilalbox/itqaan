// A finger on the mushaf: a long press raises something, a tap answers, reveals or puts away.
import { $ } from './dom.ts';
import { goHome } from './home.ts';
import { chooser, dismiss } from './menu.svelte.ts';
import { notes } from './notes.svelte.ts';
import { prefs, save } from './prefs.svelte.ts';
import { ask, peek, revealMenu, slipMenu, toggleAyah } from './review.ts';
import { close, open } from './surface.ts';
import { ui } from './ui.svelte.ts';
import { point } from './view.ts';
import { whereOn } from './whereabouts.ts';

const HOLD = 340; // ms
const SLOP = 9; // px a finger may wander and still be holding

/** What a long press raises: the notes, unless the word is hidden and there is something to answer or reveal first. */
function raise(el: HTMLElement) {
	if (el.classList.contains('mask')) void ask(el);
	else if (ui.mode === 'review' && el.matches('.hid,.end')) revealMenu(el);
	else void open(el);
}
/** a question of the test, answered or not */
const isAsked = (el: HTMLElement) => ui.mode === 'test' && el.matches('.mask,.kept,.wrong');
/** What a press does by keyboard or for a screen reader: what a tap does where that does something, and otherwise what holding does. */
export function act(el: HTMLElement) {
	if (isAsked(el)) return void ask(el);
	const slip = el.classList.contains('slip');
	if (ui.mode === 'review') {
		if (el.classList.contains('end')) return toggleAyah(el.dataset.k!);
		if (slip) return void slipMenu(el);
		if (el.classList.contains('hid')) return peek(el);
	}
	if (ui.inspecting && slip) return void slipMenu(el);
	raise(el);
}
const wordAt = (n: EventTarget | null) =>
	n instanceof Element ? n.closest<HTMLElement>('.w:not(.deco)') : null;

export function handlePresses(mushaf: HTMLElement) {
	let press: {
		el: HTMLElement | null;
		x: number;
		y: number;
		type: string;
		glow?: ReturnType<typeof setTimeout>;
		timer?: ReturnType<typeof setTimeout>;
	} | null = null;
	let held = false; // a long press has raised something, and the finger is still down
	let tap: { el: HTMLElement | null } | null = null;
	let spent = false; // releasing a long press must not click what has risen under the finger
	const drop = () => {
		clearTimeout(press?.timer);
		clearTimeout(press?.glow);
		press?.el?.classList.remove('pressing');
		press = null;
	};
	const off = new AbortController();
	const { signal } = off;
	const on = mushaf.addEventListener.bind(mushaf);
	const inNotes = (e: Event) => (e.target as Element).closest('#surface') !== null;

	on(
		'pointerdown',
		(e) => {
			if (e.button || inNotes(e)) return;
			drop();
			held = false;
			const el = wordAt(e.target);
			press = { el, x: e.clientX, y: e.clientY, type: e.pointerType };
			if (!el) return;
			press.glow = setTimeout(() => el.classList.add('pressing'), 70);
			press.timer = setTimeout(() => {
				held = true;
				navigator.vibrate?.(8);
				if (!prefs.held) {
					prefs.held = true;
					save();
					$('#hint')?.remove();
				}
				raise(el);
			}, HOLD);
		},
		{ signal },
	);
	on(
		'pointermove',
		(e) => {
			if (!press) return;
			if (!held) {
				if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) drop();
				return;
			}
			if (!notes.sel) return;
			// finger still down: slide to a neighbouring word to correct the aim
			const w = wordAt(document.elementFromPoint(e.clientX, e.clientY));
			if (!w || w === notes.sel.el || w.matches('.mask,.hid')) return;
			notes.sel.el = w;
			void open(w);
		},
		{ signal },
	);
	on(
		'pointercancel',
		() => {
			drop();
			held = false;
		},
		{ signal },
	);
	addEventListener(
		'pointerdown',
		() => {
			spent = false;
		},
		{ capture: true, signal },
	);
	addEventListener(
		'pointerup',
		() => {
			if (!press) return;
			spent = held;
			tap = held ? null : { el: press.el };
			drop();
			held = false;
		},
		{ signal },
	);
	addEventListener(
		'click',
		(e) => {
			if (!spent) return;
			spent = false;
			e.stopPropagation();
			e.preventDefault();
		},
		{ capture: true, signal },
	);
	// act on click, not pointerup: otherwise the same tap also lands on whatever just appeared under the finger
	on(
		'click',
		(e) => {
			if (inNotes(e)) return;
			const head = (e.target as Element).closest<HTMLElement>('.head button');
			if (head && !chooser.now && !notes.sel) {
				tap = null;
				ui.strip = false;
				if (head.matches('.suras')) return goHome('suras');
				ui.parts = whereOn(Number(head.closest<HTMLElement>('.page')!.dataset.p));
				return;
			}
			// a screen reader presses without a finger: the number of an ayah in what it reads, or the word that can be reached
			const number = (e.target as Element).closest('.aloud button');
			const said = number
				? $(`.w.end[data-k="${number.parentElement!.dataset.k}"]`, number.closest('.page')!)
				: !tap && e.detail === 0
					? wordAt(e.target)
					: null;
			if (number || !tap) {
				tap = null;
				if (said) act(said);
				return;
			}
			const { el } = tap;
			tap = null;
			if (chooser.now) return dismiss();
			if (notes.sel) return close();
			if (el && isAsked(el)) return void ask(el);
			if (ui.mode === 'review' && el && !ui.strip) {
				if (el.classList.contains('end')) return toggleAyah(el.dataset.k!);
				if (el.classList.contains('slip')) return void slipMenu(el);
				if (el.classList.contains('hid')) return peek(el);
			}
			if (ui.inspecting && el?.classList.contains('slip') && !ui.strip) return void slipMenu(el);
			point(null);
			ui.strip = !ui.strip;
		},
		{ signal },
	);
	on(
		'touchmove',
		(e) => {
			if (held && e.cancelable) e.preventDefault();
		},
		{ passive: false, signal },
	);
	on(
		'contextmenu',
		(e) => {
			e.preventDefault();
			const el = wordAt(e.target);
			if (!el || press?.type === 'touch' || held) return;
			drop();
			raise(el);
		},
		{ signal },
	);
	document.addEventListener(
		'contextmenu',
		(e) => {
			if (!(e.target as Element).closest('#surface, #settings')) e.preventDefault();
		},
		{ signal },
	);
	return () => off.abort();
}
