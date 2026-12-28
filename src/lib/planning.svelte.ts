// The plan as the app keeps it: what is due today, the pages that were recited and wait to be called firm, shaky or weak, and which
// of its screens is open. The rules are in plan.ts and passes.ts.
import { ayatOf } from './data.ts';
import { Kept } from './kept.svelte.ts';
import {
	dayOf,
	type Firmness,
	type Pages,
	passesIn,
	readWaiting,
	type Waiting,
	waitingWith,
} from './passes.ts';
import { type Due, dueOn, onDay, packPlan, portionOf, readPlan, recited, setUp } from './plan.ts';
import { PAGES } from './prefs.svelte.ts';
import { recitation } from './recitation.ts';

const KEY = 'itqaan-plan';
const WAITING = 'itqaan-recited';
export type PlanScreen = 'today' | 'map' | 'setup';
const NOTHING: Due = { portion: [], weak: [] };

class Planning {
	#kept = new Kept(KEY, readPlan, (plan) => plan && packPlan(plan));
	today = $state(dayOf(new Date()));
	/** the plan as it stands today, or none if it was never set up */
	plan = $derived(this.#kept.now && onDay(this.#kept.now, this.today));
	due = $derived(this.plan ? dueOn(this.plan, this.today) : NOTHING);
	/** in the order they are recited */
	pages = $derived([...this.due.portion, ...this.due.weak]);
	/** the portion as it was when it was begun */
	portion = $derived(this.plan ? portionOf(this.plan) : []);

	#waits = new Kept(WAITING, (text) => readWaiting(text, PAGES));
	/** told by the reader, and only until they have said how it went */
	#elsewhere = $state.raw<Waiting[] | null>(null);
	/** what was recited in itqaan and waits */
	waiting = $derived(this.#waits.now);
	/** what the reader is asked about */
	asked = $derived(this.#elsewhere ?? this.waiting);
	#asks = $state(false);
	/** the reader is being asked how firm those were. No longer once they have said so in another tab. */
	asking = $derived(this.#asks && this.asked.length > 0);
	screen = $state<PlanScreen | null>(null);
	/** the pages being recited because they are due: + leads from one to the next, wherever they are */
	route: number[] | null = null;
	/** recited from the plan: once it is over the reader goes back to it */
	fromPlan = false;

	constructor() {
		recitation.onOver(() => {
			this.goesOn();
			this.#wait(this.#recited());
		});
	}

	/** A new day may have come. */
	look() {
		this.today = dayOf(new Date());
	}
	#wait(more: Waiting[]) {
		if (more.length) this.#waits.change((xs) => waitingWith(xs, more));
	}
	/** The pages of the recitation going on that are in the plan and were recited to their end. */
	#recited(): Waiting[] {
		const { plan } = this;
		if (!plan) return [];
		const day = dayOf(new Date());
		return passesIn(recitation).flatMap((x) => (plan.pages[x.p] ? { ...x, day } : []));
	}
	/** the pages kept by secure(), as they are kept, each with what waited of it before */
	#secured = new Map<number, { now: string; had?: Waiting }>();
	/** The page may never be seen again: what has been recited so far is not to be lost with it. */
	secure() {
		this.goesOn();
		const more = this.#recited();
		const had = new Map(this.waiting.map((x) => [x.p, x]));
		this.#wait(more);
		const now = new Map(this.waiting.map((x) => [x.p, x]));
		for (const { p } of more) this.#secured.set(p, { now: JSON.stringify(now.get(p)), had: had.get(p) });
	}
	/** It is seen again, and the recitation is not over: what was secured does not wait yet, or it would count twice. */
	goesOn() {
		const secured = new Map(this.#secured);
		this.#secured.clear();
		if (!secured.size) return;
		this.#waits.change((xs) =>
			xs.flatMap((x) => {
				const s = secured.get(x.p);
				return s?.now === JSON.stringify(x) ? (s.had ?? []) : x;
			}),
		);
	}

	// ---------------------------------------------------------------- how it went
	/** A recitation is over: asks how firm its pages were, if any was recited. */
	ask() {
		this.#elsewhere = null;
		this.#asks = this.waiting.length > 0;
		if (!this.#asks) this.fromPlan = false;
	}
	/** Recited in ṣalāh, or to a teacher: all that is due, until the reader says how far. */
	elsewhere() {
		this.look();
		const misses = { peeks: 0, words: 0, sounds: 0 };
		this.#elsewhere = this.pages.map((p) => ({ p, day: this.today, how: 'elsewhere', misses }));
		this.#asks = true;
	}
	/** The reader has said how firm these pages were. What they were not asked about goes on waiting. */
	keep(firmness: ReadonlyMap<number, Firmness>) {
		let said = this.asked;
		this.#waits.change((xs) => {
			if (!this.#elsewhere) said = xs; // without those another tab has just been told of
			return xs.filter((x) => !firmness.has(x.p));
		});
		const passes = said.flatMap(({ p, day, how }) => {
			const f = firmness.get(p);
			return f ? { p, day, how, firmness: f } : [];
		});
		this.#kept.change((plan) => plan && recited(onDay(plan, this.today), passes));
		this.#asks = false;
		this.#elsewhere = null;
	}
	/** Not now. What was recited in itqaan goes on waiting. */
	later() {
		this.#asks = false;
		this.#elsewhere = null;
		this.fromPlan = false;
	}

	// ---------------------------------------------------------------- the pages to recite
	/** Where + leads from these pages: the next one that is due and still hidden, or null when there is none. */
	after(open: readonly number[]): number | null {
		const route = this.route ?? [];
		const left = (p: number) => !open.includes(p) && !ayatOf(p).every(recitation.isShown);
		const at = Math.max(...open.map((p) => route.indexOf(p)));
		return route.slice(at + 1).find(left) ?? route.find(left) ?? null;
	}

	// ---------------------------------------------------------------- setting up
	set(known: ReadonlyMap<number, Firmness>, pace: number) {
		this.look();
		this.#kept.change((was) => setUp(known, pace, this.today, was && onDay(was, this.today)));
	}
	clear() {
		this.#kept.change(() => undefined);
		this.#waits.change(() => []);
	}
	/** the plan as a file to save */
	file = () => JSON.stringify(this.plan && packPlan(this.plan));
	/** Takes the plan of such a file in place of this one. Says whether it was one. */
	take(text: string): boolean {
		const plan = readPlan(text);
		if (plan) this.#kept.change(() => plan);
		return !!plan;
	}
	record = (p: number): Pages[number] | undefined => this.plan?.pages[p];
}
export const planning = new Planning();
