// What the notes are about, and which facet is showing. surface.ts puts them on the screen.
import { indonesianTafsir, pageData } from './data.ts';
import { covered } from './lookalikes.ts';
import { prefs, save } from './prefs.svelte.ts';
import type { Ayah, AyahKey, Facet, PageData, Word } from './types.ts';

export interface Selection {
	el: HTMLElement;
	page: HTMLElement;
	d: PageData;
	k: AyahKey;
	v: Ayah;
	/** the ayah's tafsir in Indonesian, when that is the language and it could be loaded */
	id?: string;
	/** the word, counted from 0; for an ayah's number, its last word */
	wi: number;
	w: Word;
	/** the word sits on a difference between look-alikes */
	hot: boolean;
	/** the ayah's number was pressed, not a word */
	end: boolean;
}

class Notes {
	/** what is open now, or null */
	sel = $state.raw<Selection | null>(null);
	/** what the notes are written from; stays while they close */
	view = $state.raw<Selection | null>(null);
	/** the facet on screen. It differs from the one last looked at when a word does not have that one. */
	facet = $state<Facet>('word');
}
export const notes = new Notes();

export async function select(el: HTMLElement): Promise<Selection> {
	const page = el.closest<HTMLElement>('.page')!;
	const p = Number(page.dataset.p);
	const k = el.dataset.k!;
	const [d, id] = await Promise.all([
		pageData(p),
		prefs.lang === 'id'
			? indonesianTafsir(p)
					.then((x) => x[k])
					.catch(() => undefined)
			: undefined,
	]);
	const v = d.v[k];
	const n = Number(el.dataset.w);
	const end = n < 0;
	const wi = end ? v.w.length - 1 : n;
	return { el, page, d, k, v, id, wi, w: v.w[wi], hot: !end && covered(v).has(wi), end };
}
export const facetsOf = (s: Selection): Facet[] =>
	s.v.mt.length ? ['word', 'ayah', 'similar'] : ['word', 'ayah'];

/** Shows a facet, and remembers it for the next word. */
export function seen(f: Facet) {
	notes.facet = f;
	if (prefs.facet === f) return;
	prefs.facet = f;
	save();
}
/** Which facet a word opens on: the last one looked at, if the word has it. */
export function facetFor(s: Selection, last: Facet): Facet {
	const f = s.end && last === 'word' ? 'ayah' : last; // an ayah's number is not a word
	return facetsOf(s).includes(f) ? f : s.end ? 'ayah' : 'word';
}
