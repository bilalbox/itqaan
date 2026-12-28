// How a page is laid out, as plain data and then as HTML. No DOM here, so every page can be checked in a test. All of it is for the eye:
// what a screen reader reads is in aloud.ts.
import { esc } from './dom.ts';
import type { Glyph, PageData } from './types.ts';

export type Line =
	| { kind: 'sura'; sura: number }
	| { kind: 'basmala' }
	| { kind: 'text'; glyphs: Glyph[]; centred: boolean; style: string };

export interface Layout {
	/** width of the page's text, in em */
	em: number;
	/** the first two pages: few lines, set larger */
	few: boolean;
	lines: Line[];
}

const GROW = 1.032; // the tajwid font sits a little smaller than the plain one

export function layout(d: PageData, tajwid: boolean): Layout {
	const few = d.p < 3;
	const [widest, next] = Object.values(d.lw).sort((a, b) => b - a);
	const em = widest > next * 1.04 ? next : widest; // one freak line must not shrink the page
	const grow = tajwid ? GROW : 1;
	const last = few ? Math.max(...Object.keys(d.lines).map(Number)) : 15;
	const lines: Line[] = [];
	for (let n = 1; n <= last; n++) {
		const head = d.heads[n];
		if (head) lines.push(head[0] === 'sura' ? { kind: 'sura', sura: head[1] } : { kind: 'basmala' });
		const glyphs = d.lines[n];
		if (!glyphs) continue;
		const own = d.lw[n];
		const centred = own / em < 0.93;
		// the tajwid font stretches the letters of some lines sideways: bring each back to the width the plain page gives it
		const style = tajwid
			? `width:${d.tw[n]}em;transform:scaleX(${(Math.min(em, centred ? own : em) * grow) / d.tw[n]})`
			: own > em
				? `font-size:${em / own}em`
				: '';
		lines.push({ kind: 'text', glyphs, centred, style });
	}
	return { em: em * grow, few, lines };
}

export interface Dress {
	/** CSS that picks the page's own font, and the first page's for the basmala */
	face: string;
	opening: string;
	basmala: string[];
	suraName: (n: number) => string;
}

export function linesHTML(x: Layout, dress: Dress): string {
	return x.lines
		.map((l) => {
			if (l.kind === 'sura')
				return `<div class="sura" aria-hidden="true"><span>سورة ${esc(dress.suraName(l.sura))}</span></div>`;
			if (l.kind === 'basmala')
				return `<div class="l c" aria-hidden="true" style="${dress.opening}">${dress.basmala.map((g) => `<span class="w deco">${esc(g)}</span>`).join(' ')}</div>`;
			const words = l.glyphs.map(
				([g, k, w]) =>
					`<span class="w${w < 0 ? ' end' : ''}" data-k="${k}" data-w="${w}"><i aria-hidden="true">${esc(g)}</i></span>`,
			);
			return `<div class="l${l.centred ? ' c' : ''}" style="${dress.face}"><span class="fit" style="${l.style}">${words.join('')}</span></div>`;
		})
		.join('');
}
