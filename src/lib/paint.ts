// Shows each word of a drawn page as it should be now: hidden, revealed, marked, or part of a question.
import { pageData } from './data.ts';
import { $, $$ } from './dom.ts';
import { questions } from './lookalikes.ts';
import { prefs } from './prefs.svelte.ts';
import { recitation } from './recitation.ts';
import type { PageData } from './types.ts';
import { pointed, results, ui } from './ui.svelte.ts';
import { weak } from './weak.svelte.ts';

/** Shows these words as they should be, all but the questions of the test. */
export function paintWords(words: Iterable<HTMLElement>) {
	const review = ui.mode === 'review';
	const checks = review || ui.inspecting;
	for (const w of words) {
		const id = `${w.dataset.k}/${w.dataset.w}`;
		const k = w.dataset.k!;
		const n = Number(w.dataset.w);
		w.classList.remove('mask', 'cont', 'slip', 'kept');
		w.classList.toggle('hid', review && !w.matches('.end,.deco') && recitation.isHidden(k, n));
		const check = checks ? recitation.check(k, n) : undefined;
		w.classList.toggle('check', !!check);
		w.classList.toggle('sound', !!check?.sound);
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
	paintWords($$('.w', page));
	if (ui.mode !== 'test') return;
	for (const [k, v] of Object.entries(d.v))
		for (const q of questions(v)) {
			const look = results.get(`${k}/${q.m.i}`) ?? 'mask';
			q.span.forEach((i, n) => {
				$(`.w[data-k="${k}"][data-w="${i}"]`, page)?.classList.add(look, ...(n ? ['cont'] : []));
			});
		}
}
weak.onTaken(() => void repaint());
export async function repaint() {
	await Promise.all($$('.page[data-full]').map(async (e) => paint(e, await pageData(Number(e.dataset.p)))));
}
