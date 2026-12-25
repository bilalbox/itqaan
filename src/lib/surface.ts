// Raises the notes from the page, and puts them away again, in one of three styles.
import { flushSync } from 'svelte';
import { $, $$, clear, els } from './dom.ts';
import { dismiss } from './menu.svelte.ts';
import { facetFor, notes, type Selection, seen, select } from './notes.svelte.ts';
import { prefs, save } from './prefs.svelte.ts';
import type { Facet, NotesStyle } from './types.ts';
import { ui } from './ui.svelte.ts';
import { point } from './view.ts';

const px = (name: string, value: string) => els.surface.style.setProperty(name, value);
const lineOf = (el: HTMLElement) => el.closest<HTMLElement>('.l')!;
/** makes the browser lay out what was just set, so that the next change moves from there */
const settle = (el: HTMLElement) => void el.offsetHeight;

let hiding: ReturnType<typeof setTimeout>;
function reset(name: string) {
	const { surface, home } = els;
	clearTimeout(hiding);
	if (surface.parentNode !== home) home.append(surface);
	surface.removeAttribute('style');
	surface.className = name;
	surface.hidden = false;
}
const hideAfter = (ms: number) => {
	hiding = setTimeout(() => {
		els.surface.hidden = true;
	}, ms);
};

interface View {
	open(s: Selection, fresh: boolean): void;
	/** another facet was chosen */
	facet(): void;
	/** what is written changed its height */
	refit(s: Selection): void;
	close(s: Selection): void;
}

/** Sheet: hugs its content at the foot of the screen; swipe between facets, pull up for more, flick down to dismiss. */
class Sheet implements View {
	full = false;
	#height = 0;

	open(s: Selection, fresh: boolean) {
		const { surface } = els;
		const paper = $('.paper', s.page)!.getBoundingClientRect();
		if (fresh || !surface.classList.contains('v-sheet')) reset('v-sheet');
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
	facet() {
		this.#show('smooth');
		if (!this.full) this.rest();
	}
	refit() {
		if (!this.full) this.rest();
	}
	/** the panes were swiped, and came to rest */
	swiped() {
		const row = $('.panes', els.surface);
		if (!row || !notes.sel) return;
		const left = row.getBoundingClientRect().left;
		const pane = $$('.pane', row).find((p) => Math.abs(p.getBoundingClientRect().left - left) < 6);
		if (!pane || pane.dataset.f === notes.facet) return;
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

/** Card: one thing at a time beside the word, the rest of the page steps back. */
class Card implements View {
	#up = false;

	open(s: Selection, fresh: boolean) {
		if (fresh || !els.surface.classList.contains('v-card')) reset('v-card');
		clear('ayah');
		s.page.classList.add('spot');
		for (const e of $$(`.w[data-k="${s.k}"]`, s.page)) e.classList.add('ayah');
		this.#place(s, fresh);
	}
	#place(s: Selection, fresh: boolean) {
		const { surface } = els;
		const before = surface.style.height;
		surface.style.height = '';
		const r = s.el.getBoundingClientRect();
		const line = lineOf(s.el).getBoundingClientRect();
		const width = surface.offsetWidth;
		const below = innerHeight - line.bottom - 14;
		const above = line.top - 44;
		const want = Math.min(surface.scrollHeight, innerHeight * 0.58);
		this.#up = below < want && above > below;
		const h = Math.min(want, this.#up ? above : below);
		const x = Math.max(10, Math.min(innerWidth - width - 10, r.left + r.width / 2 - width / 2));
		px('--x', `${x}px`);
		px('--ox', `${r.left + r.width / 2 - x}px`);
		px('--oy', this.#up ? '100%' : '0%');
		if (!fresh && before) {
			surface.style.height = before;
			settle(surface);
		}
		surface.style.top = `${this.#up ? line.top - 6 - h : line.bottom + 6}px`;
		surface.style.height = `${h}px`;
		settle(surface);
		surface.classList.add('in');
	}
	facet() {
		if (notes.sel) this.#place(notes.sel, false);
	}
	refit(s: Selection) {
		this.#place(s, false);
	}
	grew(item: HTMLElement, opened: boolean) {
		if (!notes.sel) return;
		const { surface } = els;
		surface.style.height = '';
		const want = Math.min(surface.scrollHeight, innerHeight * 0.58);
		const line = lineOf(notes.sel.el).getBoundingClientRect();
		const h = Math.min(
			want,
			this.#up ? line.top - 44 : innerHeight - Number.parseFloat(surface.style.top) - 14,
		);
		surface.style.height = `${h}px`;
		if (this.#up) surface.style.top = `${line.top - 6 - h}px`;
		if (opened) $('.scroll', surface)!.scrollTo({ top: item.offsetTop - 12, behavior: 'smooth' });
	}
	close(s: Selection) {
		s.page.classList.remove('spot');
		els.surface.classList.remove('in');
		hideAfter(180);
	}
}

/** Fold: the page parts at the pressed line and everything about the word is written in the gap, scrolled to what was last read. */
class Fold implements View {
	#at = 0;

	open(s: Selection) {
		const { surface } = els;
		reset('v-fold');
		$('.paper', s.page)!.append(surface);
		this.#part(s);
		settle(surface);
		surface.classList.add('in');
		// the line above stays in view: there is more up there
		surface.scrollTop =
			notes.facet === 'word' ? 0 : $(`section[data-f=${notes.facet}]`, surface)!.offsetTop - 26;
		this.#at = surface.scrollTop;
	}
	/** Makes the gap as tall as what is written asks, and moves the lines apart to fit it. */
	#part(s: Selection) {
		const { surface } = els;
		const paper = $('.paper', s.page)!;
		const line = lineOf(s.el);
		const P = paper.getBoundingClientRect();
		const l = line.getBoundingClientRect();
		// where the line stands when the page is not parted
		const y = l.bottom - new DOMMatrix(getComputedStyle(line).transform).m42 - P.top;
		surface.style.height = 'auto';
		const h = Math.min(surface.offsetHeight, P.height * 0.54);
		surface.style.height = '';
		const tail = $('.lines', s.page)!.lastElementChild === line ? 0 : l.height * 1.4;
		const up = Math.max(0, Math.min(y + h + tail - P.height, y - l.height - 34));
		px('--y', `${y - up}px`);
		px('--fh', `${h}px`);
		px('--cut', `${h ? (up / h) * 100 : 0}%`);
		const rows = $$('.l,.sura', s.page);
		const at = rows.indexOf(line);
		rows.forEach((e, i) => {
			e.style.transform = `translateY(${i <= at ? -up : h - up}px)`;
		});
		$('.head', s.page)!.style.opacity = up ? '0' : '';
		$('.foot', s.page)!.style.opacity = '0';
	}
	facet() {}
	refit(s: Selection) {
		const top = els.surface.scrollTop;
		this.#part(s);
		els.surface.scrollTop = top;
	}
	/** Whichever section the scroll position points at is what is being read. */
	read() {
		const { surface: el } = els;
		const max = el.scrollHeight - el.clientHeight;
		if (!notes.sel || max < 8 || Math.abs(el.scrollTop - this.#at) < 12) return;
		this.#at = -99;
		const y = el.scrollTop + (el.clientHeight * el.scrollTop) / max;
		const section = $$('section', el).findLast((x) => x.offsetTop <= y + 14);
		if (section) seen(section.dataset.f as Facet);
	}
	#join(s: Selection) {
		for (const e of $$('.l,.sura', s.page)) e.style.transform = '';
		$('.head', s.page)!.style.opacity = '';
		$('.foot', s.page)!.style.opacity = '';
	}
	/** closes at once, before the page parts somewhere else */
	snap(s: Selection) {
		const rows = $$('.l,.sura', s.page);
		for (const e of rows) e.style.transition = 'none';
		this.#join(s);
		settle(s.page);
		for (const e of rows) e.style.transition = '';
	}
	close(s: Selection) {
		els.surface.classList.remove('in');
		this.#join(s);
		hideAfter(460);
	}
}

const sheet = new Sheet();
const card = new Card();
const fold = new Fold();
const VIEW: Record<NotesStyle, View> = { sheet, card, fold };
const view = () => VIEW[prefs.notes];

// ---------------------------------------------------------------- open and close
export async function open(el: HTMLElement, facet?: Facet) {
	const before = notes.sel;
	if (before && prefs.notes === 'fold') fold.snap(before);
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
	els.surface.setAttribute('aria-label', s.w.t);
	if (before && before.page !== s.page) before.page.classList.remove('spot');
	flushSync();
	view().open(s, fresh);
}
export function close() {
	const s = notes.sel;
	if (!s) return;
	notes.sel = null;
	clear('on');
	view().close(s);
}
export function showFacet(f: Facet) {
	seen(f);
	flushSync();
	view().facet();
}
/** what is written changed its height */
export function refit() {
	flushSync();
	if (notes.sel) view().refit(notes.sel);
}
export function setStyle(style: NotesStyle) {
	const s = notes.sel;
	close();
	reset('');
	els.surface.hidden = true;
	prefs.notes = style;
	save();
	if (s) setTimeout(() => open(s.el), 60);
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
		if (prefs.notes !== 'sheet' || !notes.sel) return;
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
			if (e.target === surface) {
				if (prefs.notes === 'fold') fold.read();
			} else if ((e.target as Element).matches('.panes')) {
				clearTimeout(swipe);
				swipe = setTimeout(() => sheet.swiped(), 60);
			}
		},
		{ capture: true, passive: true, signal },
	);
	on(
		'toggle',
		(e) => {
			const item = e.target as HTMLDetailsElement;
			if (!notes.sel) return;
			if (prefs.notes === 'sheet') sheet.grew(item.open);
			if (prefs.notes === 'card') card.grew(item, item.open);
		},
		{ capture: true, signal },
	);
	return () => off.abort();
}
