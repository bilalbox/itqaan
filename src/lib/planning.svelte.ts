// The plan as the app keeps it: what is due today, the pages that were recited and wait to be called firm, shaky or weak, and which
// of its screens is open. The rules are in plan.ts and passes.ts.
import { Kept } from './kept.svelte.ts';
import {
	dayOf,
	type Firmness,
	type Pages,
	type Recited,
	readWaiting,
	type Waiting,
	waitingWith,
} from './passes.ts';
import { type Due, dueOn, onDay, packPlan, portionOf, readPlan, recited, setUp } from './plan.ts';
import { PAGES } from './prefs.svelte.ts';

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
	/** they were recited from the plan, and the reader goes back to it once they have answered */
	back = false;

	/** A new day may have come. */
	look() {
		this.today = dayOf(new Date());
	}
	/** These pages were recited today. Those of them that are in the plan wait to be asked about, and are returned. */
	wait(recited: readonly Recited[]): Waiting[] {
		const { plan } = this;
		const day = dayOf(new Date());
		const more = recited.flatMap((x) => (plan?.pages[x.p] ? { ...x, day } : []));
		if (more.length) this.#waits.change((xs) => waitingWith(xs, more));
		return more;
	}
	/** the pages kept by secure(), as they are kept, each with what waited of it before */
	#secured = new Map<number, { now: string; had?: Waiting }>();
	/** Has these pages wait although their recitation is not over, or not judged: itqaan may never be seen again. */
	secure(recited: readonly Recited[]) {
		this.goesOn();
		const had = new Map(this.waiting.map((x) => [x.p, x]));
		const more = this.wait(recited);
		const now = new Map(this.waiting.map((x) => [x.p, x]));
		for (const { p } of more) this.#secured.set(p, { now: JSON.stringify(now.get(p)), had: had.get(p) });
	}
	/** It is seen again, or the recitation is over: what was secured does not wait yet, or it would count twice. */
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
	/** Asks how firm the pages were that wait, if there are any. */
	ask(back = false) {
		this.#elsewhere = null;
		this.back = back;
		this.#asks = this.waiting.length > 0;
	}
	/** Recited in ṣalāh, or to a teacher: all that is due, until the reader says how far. */
	elsewhere() {
		this.look();
		const misses = { peeks: 0, words: 0, sounds: 0 };
		this.back = false;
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
