// Shows each word of a drawn page as it should be now: hidden, revealed, marked, or part of a question.
import { BASMALA_TEXT, passages, readable } from './aloud.ts';
import { mushafIndex, pageData } from './data.ts';
import { $, $$, esc } from './dom.ts';
import { t } from './i18n.ts';
import { questions } from './lookalikes.ts';
import { prefs } from './prefs.svelte.ts';
import { reciting } from './reciting.ts';
import type { PageData } from './types.ts';
import { pointed, results, ui } from './ui.svelte.ts';
import { weak } from './weak.svelte.ts';

/** what the words of each drawn page say */
const written = new WeakMap<Element, PageData>();
const COVERED = '.w.mask,.w.hid:not(.peek)';
const covered = (w: Element) => w.matches(COVERED);
const ayahName = (k: string) => t().vm.ayah(Number(k.split(':')[1]));

/** Makes a word the one that can be reached, and says what it is; never what it is while it is hidden. */
export function named(w: HTMLElement) {
	const k = w.dataset.k!;
	const n = Number(w.dataset.w);
	const text = n < 0 || covered(w) ? undefined : written.get(w.closest('.page')!)?.v[k]?.w[n]?.t;
	w.tabIndex = 0;
	w.role = 'button';
	w.lang = text ? 'ar' : prefs.lang;
	w.ariaLabel = text ?? (n < 0 ? ayahName(k) : `${t().hidden}, ${ayahName(k)}`);
}
export function unnamed(w: HTMLElement) {
	for (const x of ['tabindex', 'role', 'lang', 'aria-label']) w.removeAttribute(x);
}
/** Writes out what can be read of these ayat, or of all on the page. */
export function tell(page: HTMLElement, ks?: Iterable<string>) {
	const d = written.get(page);
	const box = $('.aloud', page);
	if (!d || !box) return;
	const gone = $$(COVERED, page); // looked for once: a page may have forty ayat
	for (const k of ks ?? Object.keys(d.v)) {
		const to = $(`p[data-k="${k}"] > span`, box);
		if (!to) continue;
		const hidden = new Set(gone.filter((w) => w.dataset.k === k).map((w) => Number(w.dataset.w)));
		const html = readable(
			d.v[k].w.map((w) => w.t),
			(i) => hidden.has(i),
		)
			.map((x) => (x === null ? `<span lang="${prefs.lang}">${t().hidden}</span>` : esc(x)))
			.join(' ');
		if (to.innerHTML !== html) to.innerHTML = html;
	}
	const stop = $('.w[tabindex]', page);
	if (stop) named(stop);
}
/** The page once more, to be read out: its ayat as text, each with a button that does what its number does. */
function write(page: HTMLElement, d: PageData) {
	written.set(page, d);
	const { surahs } = mushafIndex();
	const box = $('.aloud', page) ?? document.createElement('div');
	box.className = 'aloud';
	box.innerHTML = passages(d)
		.map((x) =>
			x.kind === 'sura'
				? `<h2>سورة ${esc(surahs[x.sura - 1][0])}</h2>`
				: x.kind === 'basmala'
					? `<p>${BASMALA_TEXT}</p>`
					: `<p data-k="${x.k}"><span></span> <button type="button" tabindex="-1" lang="${prefs.lang}">${ayahName(x.k)}</button></p>`,
		)
		.join('');
	if (!box.isConnected) $('.paper', page)!.append(box);
}

/** Shows these words as they should be, all but the questions of the test. */
export function paintWords(words: Iterable<HTMLElement>) {
	const review = ui.mode === 'review';
	const slips = review || ui.inspecting;
	for (const w of words) {
		const id = `${w.dataset.k}/${w.dataset.w}`;
		const k = w.dataset.k!;
		const n = Number(w.dataset.w);
		w.classList.remove('mask', 'cont', 'wrong', 'kept');
		w.classList.toggle('hid', review && !w.matches('.end,.deco') && reciting.now.isHidden(k, n));
		const slip = slips
			? (reciting.now.slipAt(k, n) ?? (ui.listening ? undefined : reciting.now.doubtAt(k, n)))
			: undefined;
		w.classList.toggle('slip', !!slip);
		w.classList.toggle('sound', !!slip?.sound);
		const at = pointed.at;
		const here = !!at && at.k === k && n >= at.from && n < at.to;
		w.classList.toggle('arrive', here);
		w.classList.toggle('found', here && !!at.found);
		const mark = prefs.marks && weak.marks[id];
		if (mark) w.dataset.weak = String(mark[0]);
		else delete w.dataset.weak;
	}
}
export function paint(page: HTMLElement, d: PageData) {
	if (!$('.aloud', page) || $('.aloud button', page)?.lang !== prefs.lang) write(page, d);
	paintWords($$('.w', page));
	if (ui.mode === 'test') mask(page, d);
	tell(page);
}
/** The questions of the test, and how they were answered. */
function mask(page: HTMLElement, d: PageData) {
	for (const [k, v] of Object.entries(d.v))
		for (const q of questions(v)) {
			const look = results.get(`${k}/${q.m.i}`)?.look ?? 'mask';
			q.span.forEach((i, n) => {
				$(`.w[data-k="${k}"][data-w="${i}"]`, page)?.classList.add(look, ...(n ? ['cont'] : []));
			});
		}
}
weak.onTaken(() => void repaint());
export async function repaint() {
	await Promise.all($$('.page[data-full]').map(async (e) => paint(e, await pageData(Number(e.dataset.p)))));
}
