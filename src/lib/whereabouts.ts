// The head of a page: which juzʾ and ḥizb the reader is in, and in murājaʿah how much of that ḥizb has been revealed. Pressing it raises
// the way to another. It goes by the top of the page, and in murājaʿah by the last ayah revealed on it.
import { ayatOf, mushafIndex } from './data.ts';
import { $, $$ } from './dom.ts';
import { arNum, JUZ } from './i18n.ts';
import { onPages, open, pageEl } from './pager.ts';
import { fraction, standing } from './parts.ts';
import { quartersOf } from './range.ts';
import { reciting } from './reciting.ts';
import type { AyahKey } from './types.ts';
import { ui } from './ui.svelte.ts';

const top = (p: number): AyahKey => {
	const { s, a } = mushafIndex().pages[p - 1];
	return `${s}:${a}`;
};
const label = (k: AyahKey) => {
	const { juz, hizb, quarters } = standing(k);
	return `الجزء ${JUZ[juz - 1]} · الحزب ${arNum(hizb)} ${fraction(quarters)}`.trim();
};
/** Written into the head of every page as the pages are made. */
export const whereHTML = (p: number) =>
	`<button type="button" class="where" tabindex="-1" aria-haspopup="dialog"><span>${label(top(p))}</span><i class="way" aria-hidden="true"><b></b><b></b><b></b><b></b></i></button>`;

/** The ayah the reader is at on this page. */
export const whereOn = (p: number): AyahKey =>
	(ui.mode === 'review' && ayatOf(p).findLast(reciting.now.isShown)) || top(p);

/** the ḥizb asked about last: this comes with every word that is heard */
let counted: { hizb: number; ayat: AyahKey[][] } | undefined;
function shares(hizb: number) {
	if (counted?.hizb !== hizb) counted = { hizb, ayat: quartersOf(hizb) };
	return counted.ayat.map((ks) => ks.filter(reciting.now.isShown).length / ks.length);
}

/** the pages whose head may say something else than their top */
let told: number[] = [];
function tell() {
	const here = open();
	for (const p of new Set([...told, ...here])) {
		const el = $('.where', pageEl(p)!)!;
		const on = here.includes(p);
		const k = on ? whereOn(p) : top(p);
		const said = label(k);
		const words = $('span', el)!;
		if (words.textContent !== said) words.textContent = said;
		for (const b of $$('.head button', pageEl(p)!)) b.tabIndex = on ? 0 : -1;
		if (on && ui.mode === 'review') {
			const done = shares(standing(k).hizb);
			$$('b', el).forEach((b, i) => {
				b.style.setProperty('--done', String(done[i]));
			});
		}
	}
	told = here;
}
onPages(tell);
reciting.onChange(tell);
