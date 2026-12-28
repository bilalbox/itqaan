// What is due today. A rotation brings every memorised page round, a portion a day, however firm it is. Weak pages also return early,
// a few a day; shaky ones wait for the rotation. A portion that was not finished waits: nothing piles up. Pure: told the day, it
// gives a plan back. Why it is done so: docs/adr/0002-rotation-with-early-returns.md.
import { mushafIndex, pageOfAyah } from './data.ts';
import {
	type Day,
	type Firmness,
	lastPass,
	markOf,
	type Pages,
	type Pass,
	packPages,
	RETURNS,
	readPages,
	withPass,
} from './passes.ts';
import { PAGES } from './prefs.svelte.ts';
import type { AyahKey, MushafIndex } from './types.ts';

export interface Plan {
	/** the days in which the rotation goes once round */
	pace: number;
	pages: Pages;
	/**
	 * The page its portion goes on from, and the day that was begun: pages recited since are done. It is the portion's first page,
	 * unless the plan was changed on the way.
	 */
	at: number;
	since: Day;
	/** the latest day on which weak pages returned, and how many did */
	returned: { day: Day; n: number };
}
export interface Due {
	/** what is left of the portion */
	portion: number[];
	weak: number[];
}

export const PACE = 30;
/** the paces offered first */
export const PACES = [30, 7] as const;
export const SLOWEST = 365;
/** the most weak pages that return in a day, so that they never crowd out the rotation. A first choice, not measured. */
export const RETURNS_A_DAY = 5;
/** where each of the seven manazil begins */
const MANAZIL: readonly AyahKey[] = ['1:1', '5:1', '10:1', '17:1', '26:1', '37:1', '50:1'];

const memorised = (pages: Pages) =>
	Object.keys(pages)
		.map(Number)
		.sort((a, b) => a - b);

/**
 * The rotation, a portion for each day. The whole Quran goes by juzʾ in 30 days and by the seven manazil in 7. Anything else is
 * shared out evenly, a page or more a day: few pages come round sooner than was asked.
 */
export function portionsOf(
	{ pace, pages }: Pick<Plan, 'pace' | 'pages'>,
	idx: MushafIndex = mushafIndex(),
): number[][] {
	const all = memorised(pages);
	const from = (starts: number[]) =>
		starts.map((p, i) => all.filter((x) => x >= p && x < (starts[i + 1] ?? PAGES + 1)));
	if (all.length === PAGES && pace === 30)
		return from(Array.from({ length: 30 }, (_, i) => idx.pages.find((x) => x.juz === i + 1)!.p));
	if (all.length === PAGES && pace === 7) return from(MANAZIL.map((k) => pageOfAyah(k, idx)));
	const n = Math.min(pace, all.length);
	return Array.from({ length: n }, (_, i) =>
		all.slice(Math.floor((i * all.length) / n), Math.floor(((i + 1) * all.length) / n)),
	);
}
/** Which portion is being recited: the one with this page, or the next one after it. */
const portionAt = (portions: number[][], page: number) =>
	Math.max(
		0,
		portions.findIndex((ps) => ps.at(-1)! >= page),
	);
const doneSince = (plan: Plan, p: number) => (lastPass(plan.pages[p])?.day ?? -1) >= plan.since;

/** The pages of a portion that were to be recited when it was begun: those before `at` had been, under the plan as it was before. */
const asked = (plan: Plan, ps: number[]) => (ps.at(-1)! < plan.at ? ps : ps.filter((p) => p >= plan.at));

/** The portion being recited, as it was when it was begun. */
export function portionOf(plan: Plan, idx?: MushafIndex): number[] {
	const portions = portionsOf(plan, idx);
	const ps = portions[portionAt(portions, plan.at)];
	return ps ? asked(plan, ps) : [];
}

/** What is due on this day, in the order to recite it. The plan is to have been brought to the day first (onDay). */
export function dueOn(plan: Plan, today: Day, idx?: MushafIndex): Due {
	const portion = portionOf(plan, idx).filter((p) => !doneSince(plan, p));
	const room = RETURNS_A_DAY - (plan.returned.day === today ? plan.returned.n : 0);
	const weak = memorised(plan.pages)
		.filter((p) => (plan.pages[p].back?.due ?? Infinity) <= today && !portion.includes(p))
		.map((p) => ({ p, ...plan.pages[p].back! }))
		.sort((a, b) => a.step - b.step || a.due - b.due || a.p - b.p)
		.slice(0, Math.max(0, room))
		.map((x) => x.p);
	return { portion, weak };
}

/** The plan on a new day: the next portion begins if the last one was finished on an earlier day. */
export function onDay(plan: Plan, today: Day, idx?: MushafIndex): Plan {
	const portions = portionsOf(plan, idx);
	if (!portions.length) return plan;
	const i = portionAt(portions, plan.at);
	const ps = asked(plan, portions[i]);
	if (!ps.every((p) => doneSince(plan, p))) return plan;
	if (Math.max(...ps.map((p) => lastPass(plan.pages[p])!.day)) >= today) return plan;
	return { ...plan, at: portions[(i + 1) % portions.length][0], since: today };
}

/** The plan once these pages were recited. A page that is not in it is left out: the reader has not said they know it. */
export function recited(plan: Plan, passes: ({ p: number } & Pass)[], idx?: MushafIndex): Plan {
	const pages = { ...plan.pages };
	let { returned } = plan;
	for (const { p, ...pass } of passes) {
		if (!pages[p]) continue;
		const { weak } = dueOn({ ...plan, pages, returned }, pass.day, idx);
		if (weak.includes(p)) returned = { day: pass.day, n: (returned.day === pass.day ? returned.n : 0) + 1 };
		pages[p] = withPass(pages[p], pass);
	}
	return { ...plan, pages, returned };
}

/**
 * Sets the plan up, or changes it: these pages are memorised, this firm. What is known of a page stays unless it is now called
 * something else. Weak ones return from tomorrow, as many a day as there is room for.
 */
export function setUp(
	known: ReadonlyMap<number, Firmness>,
	pace: number,
	today: Day,
	was?: Plan,
	idx?: MushafIndex,
): Plan {
	const pages: Pages = {};
	let n = 0;
	for (const [p, firmness] of [...known].sort(([a], [b]) => a - b)) {
		const had = was?.pages[p];
		if (had && markOf(had) === firmness) {
			pages[p] = had;
			continue;
		}
		pages[p] = { firmness, passes: had?.passes ?? [] };
		if (firmness === 'weak')
			pages[p].back = { step: 0, due: today + RETURNS[0] + Math.floor(n++ / RETURNS_A_DAY) };
	}
	const next: Plan = {
		pace,
		pages,
		at: 1,
		since: was?.since ?? today,
		returned: was?.returned ?? { day: today, n: 0 },
	};
	// it goes on from the page the reader had come to
	if (was) next.at = dueOn(was, today, idx).portion[0] ?? was.at;
	return next;
}

/** For storage, and for the file it can be saved to. */
export const packPlan = ({ pages, returned, ...rest }: Plan) => ({
	v: 1,
	...rest,
	returned: [returned.day, returned.n],
	pages: packPages(pages),
});
/** The plan that was kept, or none if there is none to be made of it. */
export function readPlan(text: string | null): Plan | undefined {
	let o: Record<string, unknown> | null;
	try {
		o = JSON.parse(text ?? 'null');
	} catch {
		return;
	}
	if (!o || typeof o !== 'object' || o.v !== 1) return;
	const int = (v: unknown, lo: number, hi: number) =>
		Number.isInteger(v) && Number(v) >= lo && Number(v) <= hi;
	const pages = readPages(o.pages, PAGES);
	if (!Object.keys(pages).length || !int(o.since, 0, Infinity)) return;
	const [day, n] = Array.isArray(o.returned) ? o.returned : [];
	return {
		pace: int(o.pace, 1, SLOWEST) ? Number(o.pace) : PACE,
		pages,
		at: int(o.at, 1, PAGES) ? Number(o.at) : 1,
		since: Number(o.since),
		returned: int(day, 0, Infinity) && int(n, 0, PAGES) ? { day, n } : { day: 0, n: 0 },
	};
}
