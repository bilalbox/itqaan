// The small menu that opens at a word: an answer to choose in the test, what to reveal in murajaʿah, or a possible slip.
import { flushSync } from 'svelte';
import { clear } from './dom.ts';
import type { Question } from './lookalikes.ts';
import type { PossibleSlip } from './recitation.ts';
import type { AyahKey, Place } from './types.ts';
import { ui } from './ui.svelte.ts';
import { land } from './walk.ts';

export type Menu =
	| {
			kind: 'ask';
			k: AyahKey;
			el: HTMLElement;
			words: HTMLElement[];
			q: Question;
			opts: Place[];
			picked: Place | null;
	  }
	| { kind: 'reveal'; k: AyahKey; el: HTMLElement }
	/** here: the words as the ayah has them; rule: the notes say how to tell them from the look-alike */
	| { kind: 'slip'; el: HTMLElement; slip: PossibleSlip; here: string; rule: boolean };

class Chooser {
	/** Replaced, never changed in place: what it is about stays the very thing it was raised for. */
	now = $state.raw<Menu | null>(null);
	/** where it stands on the screen */
	style = $state('');
}
export const chooser = new Chooser();

export function dismiss() {
	if (!chooser.now) return;
	const { el } = chooser.now;
	const inside = document.getElementById('chooser')?.contains(document.activeElement);
	chooser.now = null;
	clear('on');
	if (inside) land(el);
}

export function raiseMenu(menu: Menu) {
	chooser.now = menu;
	chooser.style = '';
	flushSync();
	const box = document.getElementById('chooser');
	if (!box) return;
	const r = menu.el.getBoundingClientRect();
	const line = menu.el.closest('.l')!.getBoundingClientRect();
	const { offsetWidth: w, offsetHeight: h } = box;
	const up = innerHeight - line.bottom < h + 72;
	const x = Math.max(10, Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2));
	chooser.style = `--x:${x}px;--oy:${up ? '100%' : '0%'};${up ? `bottom:${innerHeight - line.top + 4}px` : `top:${line.bottom + 4}px`}`;
	// by keyboard to the first choice; otherwise a space would choose it unseen
	(ui.walking ? (box.querySelector('button') ?? box) : box).focus({ preventScroll: true });
}
