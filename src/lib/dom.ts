export const $ = <E extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) =>
	r.querySelector<E>(s);
export const $$ = <E extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => [
	...r.querySelectorAll<E>(s),
];
export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** an open book on a wide screen: two pages at once, the odd one on the right */
export const wide = () => matchMedia('(min-width:900px) and (min-aspect-ratio:11/10)').matches;

/** The fixed parts of the screen, set once by App.svelte before anything can be touched. */
export const els = {} as {
	mushaf: HTMLElement;
	/** the notes; while folded into a page they leave their home for it */
	surface: HTMLElement;
	home: HTMLElement;
	settings: HTMLDialogElement;
	find: HTMLDialogElement;
};

export const clear = (...names: string[]) => {
	for (const n of names) for (const e of $$(`.${n}`, els.mushaf)) e.classList.remove(n);
};

/** A tap outside closes a dialog: Safari does not know closedby yet. */
export function outside(dialog: HTMLDialogElement) {
	if ('closedBy' in HTMLDialogElement.prototype) return;
	const f = (e: MouseEvent) => {
		if (e.target !== dialog) return;
		const r = dialog.getBoundingClientRect();
		if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
			dialog.close();
	};
	dialog.addEventListener('click', f);
	return () => dialog.removeEventListener('click', f);
}
