// Raises the notes at the foot of the page, and puts them away again.
import { flushSync } from 'svelte';
import { $, $$, clear, els } from './dom.ts';
import { refOf } from './i18n.ts';
import { dismiss } from './menu.svelte.ts';
import { facetFor, notes, type Selection, seen, select } from './notes.svelte.ts';
import { prefs } from './prefs.svelte.ts';
import type { Facet } from './types.ts';
import { ui } from './ui.svelte.ts';
import { point } from './view.ts';
import { land } from './walk.ts';

const px = (name: string, value: string) => els.surface.style.setProperty(name, value);
const lineOf = (el: HTMLElement) => el.closest<HTMLElement>('.l')!;
/** makes the browser lay out what was just set, so that the next change moves from there */
const settle = (el: HTMLElement) => void el.offsetHeight;

let hiding: ReturnType<typeof setTimeout>;
function reset() {
	const { surface } = els;
	clearTimeout(hiding);
	surface.removeAttribute('style');
	surface.className = '';
	surface.hidden = false;
}
const hideAfter = (ms: number) => {
	hiding = setTimeout(() => {
		els.surface.hidden = true;
	}, ms);
};

/** Sheet: hugs its content at the foot of the screen; swipe between facets, pull up for more, flick down to dismiss. */
class Sheet {
	full = false;
	#height = 0;
	/** the facet that was chosen, while the panes are on their way to it: where they pause meanwhile is not a choice */
	bound: Facet | null = null;

	open(s: Selection, fresh: boolean) {
		const { surface } = els;
		const paper = $('.paper', s.page)!.getBoundingClientRect();
		if (fresh) reset();
		this.bound = null;
		px('--x', `${paper.left + paper.width / 2}px`);
		if (innerWidth < 600) surface.style.marginLeft = `${-innerWidth / 2}px`;
		this.#show('instant');
		if (fresh) {
			this.full = false;
			settle(surface);
		}
		this.rest();
	}
	#show(behavior: ScrollBehavior) {
		const pane = $(`.pane[data-f=${notes.facet}]`, els.surface)!;
		const row = pane.parentElement!;
		row.scrollTo({
			left: row.scrollLeft + pane.getBoundingClientRect().right - row.getBoundingClientRect().right,
			behavior,
		});
	}
	/** another facet was chosen */
	facet() {
		this.bound = notes.facet;
		this.#show('smooth');
		if (!this.full) this.rest();
	}
	/** what is written changed its height */
	refit() {
		if (!this.full) this.rest();
	}
	/** a keyboard went into what is written, and it goes on below the foot of the screen: show it all */
	reached() {
		const content = $(`.pane[data-f=${notes.facet}] > div`, els.surface)!;
		if (content.offsetHeight + $('.grab', els.surface)!.offsetHeight + 26 > innerHeight * 0.46)
			this.grew(true);
	}
	/** the panes were swiped, and came to rest */
	swiped() {
		const row = $('.panes', els.surface);
		if (!row || !notes.sel) return;
		const left = row.getBoundingClientRect().left;
		const pane = $$('.pane', row).find((p) => Math.abs(p.getBoundingClientRect().left - left) < 6);
		if (pane?.dataset.f === this.bound) this.bound = null;
		if (!pane || this.bound || pane.dataset.f === notes.facet) return;
		seen(pane.dataset.f as Facet);
		if (!this.full) this.rest();
	}
	#low() {
		const content = $(`.pane[data-f=${notes.facet}] > div`, els.surface)!;
		return Math.min($('.grab', els.surface)!.offsetHeight + content.offsetHeight + 26, innerHeight * 0.46);
	}
	/** Settles low or full, and lifts the page if the pressed line would be covered. */
	rest() {
		if (!notes.sel) return;
		const { surface, mushaf } = els;
		const all = surface.offsetHeight;
		const low = this.#low();
		this.#height = this.full ? all : low;
		surface.style.transition = '';
		surface.style.transform = `translateY(${all - this.#height}px)`;
		surface.classList.toggle('full', this.full);
		const line = lineOf(notes.sel.el).getBoundingClientRect();
		const lifted = new DOMMatrix(getComputedStyle(mushaf).transform).m42;
		const over = line.bottom - lifted + 14 - (innerHeight - low);
		mushaf.style.transform = over > 0 ? `translateY(${-over}px)` : '';
	}
	drag(dy: number) {
		const { surface } = els;
		surface.style.transition = 'none';
		surface.style.transform = `translateY(${Math.max(0, surface.offsetHeight - this.#height + dy)}px)`;
	}
	/** let go after dragging by dy, at a speed in px/ms */
	drop(dy: number, speed: number) {
		if (speed > 0.5 || dy > Math.min(110, this.#height * 0.35)) {
			if (!this.full || dy >= this.#height * 0.5 || speed >= 1.4) return close();
			this.full = false;
		} else if (speed < -0.4 || dy < -50) this.full = true;
		this.rest();
	}
	/** something in it was opened: make room */
	grew(opened: boolean) {
		if (this.full || !opened) return;
		this.full = true;
		this.rest();
	}
	close() {
		els.mushaf.style.transform = '';
		els.surface.style.transition = '';
		els.surface.style.transform = '';
		this.full = false;
		hideAfter(380);
	}
}

const sheet = new Sheet();

// ---------------------------------------------------------------- open and close
export async function open(el: HTMLElement, facet?: Facet) {
	const before = notes.sel;
	const s = await select(el);
	const fresh = !before;
	ui.strip = false;
	dismiss();
	point(null);
	clear('on', 'pressing');
	for (const e of s.end ? $$(`.w[data-k="${s.k}"]`, s.page) : [el]) e.classList.add('on');
	if (facet) seen(facet);
	notes.facet = facetFor(s, prefs.facet);
	notes.sel = notes.view = s;
	els.surface.setAttribute('aria-label', refOf(s.k));
	flushSync();
	sheet.open(s, fresh);
	if (!els.surface.contains(document.activeElement)) els.surface.focus({ preventScroll: true });
}
export function close() {
	if (!notes.sel) return;
	const { el } = notes.sel;
	const inside = els.surface.contains(document.activeElement);
	notes.sel = null;
	clear('on');
	sheet.close();
	if (inside) land(el);
}
export function showFacet(f: Facet) {
	seen(f);
	flushSync();
	sheet.facet();
}
/** what is written changed its height */
export function refit() {
	flushSync();
	if (notes.sel) sheet.refit();
}

// ---------------------------------------------------------------- touch
/** Dragging the sheet: touch anywhere on it, mouse on its top. Also what scrolling and opening things inside it does. */
export function handle(surface: HTMLElement) {
	let g: {
		x: number;
		y: number;
		t: number;
		last: number;
		speed: number;
		on: boolean;
		pane: Element | null;
		grab: boolean;
	} | null = null;
	let swallow = false;
	let swipe: ReturnType<typeof setTimeout>;
	const start = (x: number, y: number, target: Element) => {
		if (!notes.sel) return;
		sheet.bound = null;
		g = {
			x,
			y,
			t: performance.now(),
			last: y,
			speed: 0,
			on: false,
			pane: target.closest('.pane'),
			grab: !!target.closest('.grab'),
		};
	};
	const move = (x: number, y: number): boolean => {
		if (!g) return false;
		const dx = x - g.x;
		const dy = y - g.y;
		if (!g.on) {
			if (Math.hypot(dx, dy) < 7) return false;
			const reading = sheet.full && !g.grab && !(dy > 0 && (g.pane?.scrollTop ?? 1) <= 0);
			if (Math.abs(dx) > Math.abs(dy) || reading) {
				g = null; // a swipe between facets, or scrolling
				return false;
			}
			g.on = true;
			g.y = y;
		}
		const now = performance.now();
		g.speed = (0.6 * (y - g.last)) / Math.max(1, now - g.t) + 0.4 * g.speed;
		g.last = y;
		g.t = now;
		sheet.drag(y - g.y);
		return true;
	};
	const end = () => {
		if (g?.on) {
			sheet.drop(g.last - g.y, performance.now() - g.t > 80 ? 0 : g.speed);
			swallow = true;
			setTimeout(() => {
				swallow = false;
			}, 60);
		}
		g = null;
	};
	const off = new AbortController();
	const { signal } = off;
	const on = surface.addEventListener.bind(surface);
	on('touchstart', (e) => start(e.touches[0].clientX, e.touches[0].clientY, e.target as Element), {
		passive: true,
		signal,
	});
	on(
		'touchmove',
		(e) => {
			if (move(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault();
		},
		{ passive: false, signal },
	);
	on(
		'wheel',
		() => {
			sheet.bound = null;
		},
		{ passive: true, signal },
	);
	on('touchend', end, { signal });
	on('touchcancel', end, { signal });
	on(
		'mousedown',
		(e) => {
			if ((e.target as Element).closest('.grab')) start(e.clientX, e.clientY, e.target as Element);
		},
		{ signal },
	);
	addEventListener(
		'mousemove',
		(e) => {
			if (e.buttons) move(e.clientX, e.clientY);
		},
		{ signal },
	);
	addEventListener('mouseup', end, { signal });
	on(
		'click',
		(e) => {
			if (!swallow) return;
			e.stopPropagation();
			e.preventDefault();
		},
		{ capture: true, signal },
	);
	on(
		'scroll',
		(e) => {
			if (!(e.target as Element).matches('.panes')) return;
			clearTimeout(swipe);
			swipe = setTimeout(() => sheet.swiped(), 60);
		},
		{ capture: true, passive: true, signal },
	);
	on(
		'toggle',
		(e) => {
			if (notes.sel) sheet.grew((e.target as HTMLDetailsElement).open);
		},
		{ capture: true, signal },
	);
	on(
		'focusin',
		(e) => {
			const el = e.target as Element;
			if (notes.sel && el.closest('.pane') && el.matches(':focus-visible')) sheet.reached();
		},
		{ signal },
	);
	return () => off.abort();
}
