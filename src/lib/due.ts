// What is due, in words.
import { mushafIndex } from './data.ts';
import { pagesN, suraName, t } from './i18n.ts';
import { planning } from './planning.svelte.ts';

export const juzOfPage = (p: number) => mushafIndex().pages[p - 1].juz;
export const suraOfPage = (p: number) => suraName(mushafIndex().pages[p - 1].s);

/** "Juzʾ 14" for a whole one, and otherwise "pages 5–8". */
export function portionName(ps: readonly number[]): string {
	const [a] = ps;
	const b = ps.at(-1)!;
	const j = juzOfPage(a);
	const whole = mushafIndex().pages.filter((x) => x.juz === j).length === ps.length && juzOfPage(b) === j;
	if (whole) return t().juz(j);
	return b - a + 1 === ps.length ? t().plan.span(a, b) : pagesN(ps.length);
}
/** "Today: Juzʾ 14 and 3 weak pages" */
function dueLine(): string {
	const { due, portion } = planning;
	const parts: string[] = [];
	if (due.portion.length === portion.length && portion.length) parts.push(portionName(portion));
	else if (due.portion.length) parts.push(t().plan.left(pagesN(due.portion.length), portionName(portion)));
	if (due.weak.length) parts.push(weakN(due.weak.length));
	if (!parts.length) return t().plan.done;
	return t().plan.todayIs(parts.length > 1 ? t().plan.and(parts[0], parts[1]) : parts[0]);
}
/** What the plan has to say on home and in the settings. */
export function planLine(): string {
	const { waiting, plan } = planning;
	if (waiting.length) return t().plan.waits(pagesN(waiting.length));
	return plan ? dueLine() : t().plan.set;
}
export const weakN = (n: number) => t().plan.early(pagesN(n));
