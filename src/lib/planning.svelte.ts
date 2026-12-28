// The plan as the app keeps it: what is due today, the pages that were recited and wait to be called firm, shaky or weak, and which
// of its screens is open. The rules are in plan.ts and passes.ts.
import { ayatOf } from './data.ts';
import {
	dayOf,
	type Firmness,
	type Pages,
	passesIn,
	readWaiting,
	type Waiting,
	waitingWith,
} from './passes.ts';
import { type Due, dueOn, onDay, type Plan, packPlan, portionOf, readPlan, recited, setUp } from './plan.ts';
import { PAGES, store, stored } from './prefs.svelte.ts';
import { recitation } from './recitation.ts';

const KEY = 'itqaan-plan';
const WAITING = 'itqaan-recited';
export type PlanScreen = 'today' | 'map' | 'setup';
const NOTHING: Due = { portion: [], weak: [] };

class Planning {
	#kept = $state.raw<Plan | undefined>(readPlan(stored(KEY)));
	today = $state(dayOf(new Date()));
	/** the plan as it stands today, or none if it was never set up */
	plan = $derived(this.#kept && onDay(this.#kept, this.today));
	due = $derived(this.plan ? dueOn(this.plan, this.today) : NOTHING);
	/** in the order they are recited */
	pages = $derived([...this.due.portion, ...this.due.weak]);
	/** the portion as it was when it was begun */
	portion = $derived(this.plan ? portionOf(this.plan) : []);

	waiting = $state.raw<Waiting[]>(readWaiting(stored(WAITING), PAGES));
	/** the reader is being asked how firm those that wait were */
	asking = $state(false);
	screen = $state<PlanScreen | null>(null);
	/** the pages being recited because they are due: + leads from one to the next, wherever they are */
	route: number[] | null = null;
	/** recited from the plan: once it is over the reader goes back to it */
	fromPlan = false;

	constructor() {
		recitation.onOver(() => {
			const more = this.#recited();
			if (more.length) this.#wait(waitingWith(this.waiting, more));
		});
	}

	/** A new day may have come. */
	look() {
		this.today = dayOf(new Date());
	}
	#save(plan: Plan | undefined) {
		this.#kept = plan;
		if (plan) store(KEY, packPlan(plan));
		else store(KEY, null);
	}
	#wait(xs: Waiting[]) {
		this.waiting = xs;
		store(WAITING, xs);
	}
	/** The pages of the recitation going on that are in the plan and were recited to their end. */
	#recited(): Waiting[] {
		const { plan } = this;
		if (!plan) return [];
		const day = dayOf(new Date());
		return passesIn(recitation).flatMap((x) => (plan.pages[x.p] ? { ...x, day } : []));
	}
	/** The page may never be seen again: what has been recited so far is not to be lost with it. */
	secure() {
		const more = this.#recited();
		if (more.length) store(WAITING, waitingWith(this.waiting, more));
	}

	// ---------------------------------------------------------------- how it went
	/** A recitation is over: asks how firm its pages were, if any was recited. */
	ask() {
		this.asking = this.waiting.length > 0;
		if (!this.asking) this.fromPlan = false;
	}
	/** Recited in ṣalāh, or to a teacher: all that is due, until the reader says how far. */
	elsewhere() {
		this.look();
		const misses = { peeks: 0, words: 0, sounds: 0 };
		this.waiting = this.pages.map((p) => ({ p, day: this.today, how: 'elsewhere', misses }));
		this.asking = this.waiting.length > 0;
	}
	keep(firmness: ReadonlyMap<number, Firmness>) {
		if (this.plan) {
			const passes = this.waiting.flatMap(({ p, day, how }) => {
				const f = firmness.get(p);
				return f ? { p, day, how, firmness: f } : [];
			});
			this.#save(recited(this.plan, passes));
		}
		this.#wait([]);
		this.asking = false;
	}
	/** Not now. What was recited in itqaan goes on waiting. */
	later() {
		this.asking = false;
		this.fromPlan = false;
		if (this.waiting.some((x) => x.how === 'elsewhere')) this.waiting = readWaiting(stored(WAITING), PAGES);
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
		this.#save(setUp(known, pace, this.today, this.plan));
	}
	clear() {
		this.#save(undefined);
		this.#wait([]);
	}
	/** the plan as a file to save */
	file = () => JSON.stringify(this.plan && packPlan(this.plan));
	/** Takes the plan of such a file in place of this one. Says whether it was one. */
	take(text: string): boolean {
		const plan = readPlan(text);
		if (plan) this.#save(plan);
		return !!plan;
	}
	/** Another tab, or the installed itqaan, changed the plan. */
	heed({ key, newValue }: Pick<StorageEvent, 'key' | 'newValue'>) {
		if (key === KEY || key === null) this.#kept = readPlan(newValue);
	}
	record = (p: number): Pages[number] | undefined => this.plan?.pages[p];
}
export const planning = new Planning();
