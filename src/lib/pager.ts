// The mushaf itself: 604 pages side by side, of which only the few around the reader are drawn.
import { face, type Ink, indonesianTafsir, mushafIndex, pageData, pageFont, textFont } from './data.ts';
import { $, $$, els, esc, wide } from './dom.ts';
import { arNum, t } from './i18n.ts';
import { layout, linesHTML } from './layout.ts';
import { paint } from './paint.ts';
import { PAGES, prefs, save } from './prefs.svelte.ts';
import { ink } from './theme.ts';

const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const KEPT = 8; // pages either side that stay drawn

let pages: HTMLElement[] = [];
/** the pages that are read out: only those on screen */
let told: number[] = [];
const drawn = new Map<number, { ink: Ink; done: Promise<void> }>();
/** Told when the pages on screen, or what is drawn on them, change. */
const watchers = new Set<() => void>();
export const onPages = (f: () => void) => watchers.add(f);
const changed = () => {
	for (const f of watchers) f();
};

export const pageEl = (p: number): HTMLElement | undefined => pages[p - 1];
/** are its words there? Not while it loads, nor if it could not be loaded */
export const isDrawn = (p: number) => !!pageEl(p)?.dataset.full;
/** the pages on screen */
export function open(): number[] {
	const p = prefs.page;
	return wide() ? [p - 1 + (p % 2), p + (p % 2)] : [p];
}

/** where: the part of the head that says which juzʾ and ḥizb a page is in */
export function buildPager(where: (p: number) => string) {
	const { surahs, pages: all } = mushafIndex();
	els.mushaf.innerHTML = all
		.map(
			({ p, s, w }) =>
				`<section class="page ${p % 2 ? 'odd' : 'even'}" data-p="${p}" aria-hidden="true"><div class="paper"><div class="head"><button type="button" class="suras" tabindex="-1">سورة ${esc(surahs[s - 1][0])}</button>${where(p)}</div><div class="lines" style="--em:${w}"></div><div class="foot"><span>${arNum(p)}</span></div></div></section>`,
		)
		.join('');
	pages = $$('.page', els.mushaf);
	told = [];
}

export function fill(p: number): Promise<void> {
	const el = pageEl(p);
	if (!el) return Promise.resolve();
	const now = ink();
	const had = drawn.get(p);
	if (had?.ink === now) return had.done;
	const done = draw(el, p, now).catch(() => {
		if (drawn.get(p)?.done !== done) return;
		drawn.delete(p); // no connection, and never opened before: say so, and try again when there is one
		if (!el.dataset.full)
			$('.lines', el)!.innerHTML = `<p class="none" lang="${prefs.lang}" dir="auto">${esc(t().offline)}</p>`;
	});
	drawn.set(p, { ink: now, done });
	return done;
}

async function draw(el: HTMLElement, p: number, now: Ink) {
	if (prefs.lang === 'id') indonesianTafsir(p).catch(() => {}); // there by the time a word is held, and kept with the page
	const [d] = await Promise.all([pageData(p), pageFont(now, p), textFont('Hafs')]);
	const x = layout(d, now !== 'P');
	let basmala: string[] = [];
	if (x.lines.some((l) => l.kind === 'basmala')) {
		const [first] = await Promise.all([pageData(1), pageFont(now, 1)]);
		basmala = Object.values(first.lines)[0]!
			.slice(0, 4)
			.map((g) => g[0]);
	}
	if (drawn.get(p)?.ink !== now) return; // switched again while loading, or already far away
	const { surahs } = mushafIndex();
	const box = $('.lines', el)!;
	box.style.setProperty('--em', String(x.em));
	box.classList.toggle('few', x.few);
	box.innerHTML = linesHTML(x, {
		face: face(now, p),
		opening: face(now, 1),
		basmala,
		suraName: (n) => surahs[n - 1][0],
	});
	el.dataset.full = '1';
	paint(el, d);
	changed();
}

/** Draws the pages around p, and lets go of those far from it. */
export function near(p: number) {
	const at = wide() && p % 2 === 0 ? p - 1 : p;
	const here = open();
	for (const q of told) pageEl(q)!.ariaHidden = 'true';
	for (const q of here) pageEl(q)!.ariaHidden = null;
	told = here;
	const around = () => {
		for (const q of [at + 1, at - 1, at + 2, at - 2, at + 3]) void fill(q);
	};
	const there = here.every(isDrawn);
	const done = Promise.all(here.map(fill));
	// while there is nothing to read yet, those around it wait: they would take the connection from it
	if (there) around();
	else void done.then(() => prefs.page === p && around());
	for (const q of drawn.keys()) {
		if (!here.includes(q)) pageEl(q)!.scrollTop = 0; // on a phone on its side: come back to from its top
		if (Math.abs(q - at) <= KEPT) continue;
		drawn.delete(q);
		const el = pageEl(q)!;
		delete el.dataset.full;
		$('.lines', el)!.innerHTML = '';
		$('.aloud', el)?.remove();
	}
}

/** Where a page is taller than the screen, on a phone on its side: scrolls it until this can be seen. */
export function bring(el: Element | null | undefined, behavior: ScrollBehavior = 'smooth') {
	const page = el?.closest<HTMLElement>('.page');
	if (!el || !page || page.scrollHeight <= page.clientHeight + 1) return;
	const r = el.getBoundingClientRect();
	const top = r.top - page.getBoundingClientRect().top;
	if (top >= 8 && top + r.height <= page.clientHeight - 56) return; // the foot may be taken by murājaʿah
	page.scrollTo({
		top: page.scrollTop + top - page.clientHeight / 4,
		behavior: calm() ? 'instant' : behavior,
	});
}

export function goPage(p: number, smooth = false) {
	const anchor = pageEl(wide() && p % 2 === 0 ? p - 1 : p);
	if (!anchor) return;
	prefs.page = p;
	save();
	near(p);
	const { mushaf } = els;
	mushaf.scrollTo({
		left: mushaf.scrollLeft + anchor.getBoundingClientRect().right - mushaf.getBoundingClientRect().right,
		behavior: smooth && !calm() && !document.hidden ? 'smooth' : 'instant',
	});
	changed();
}
/** the page `by` turns away (+1 is the next page, to the left), or null at either end */
export function beside(by: number): number | null {
	const p = open()[0] + by * open().length;
	return p >= 1 && p <= PAGES ? p : null;
}

/** Is this page on the screen after the next turn? */
export function isNext(p: number): boolean {
	const next = beside(1);
	return next !== null && p >= next && p < next + open().length;
}

/** After a swipe: which page came to rest at the right edge? */
export function settled(): boolean {
	const { mushaf } = els;
	const turns = Math.round(-mushaf.scrollLeft / mushaf.clientWidth);
	const p = wide() ? turns * 2 + 1 : turns + 1;
	const el = pageEl(p);
	if (!el || Math.abs(el.getBoundingClientRect().right - mushaf.getBoundingClientRect().right) >= 4)
		return false;
	if (!open().includes(p)) {
		prefs.page = p;
		save();
	}
	near(prefs.page);
	changed();
	return true;
}

/** Night, tajwid and the test change which font a page needs. */
export const redraw = () => near(prefs.page);
