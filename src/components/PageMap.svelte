<!-- Every page of the mushaf, a row for each juzʾ, from the right. The shade says how lately a page was recited, the amber foot that it
     is shaky (half of it) or weak (all of it). One stop for the keyboard: the arrows move inside. -->
<script lang="ts">
import { mushafIndex } from '../lib/data.ts';
import { num, t, whenDay } from '../lib/i18n.ts';
import { lastPass, markOf } from '../lib/passes.ts';
import { planning } from '../lib/planning.svelte.ts';
import { PAGES } from '../lib/prefs.svelte.ts';

let { on, pick }: { on: number | null; pick: (p: number) => void } = $props();
const rows = Map.groupBy(mushafIndex().pages, (x) => x.juz);
const due = $derived(new Set(planning.pages));
let el: HTMLElement;

function look(p: number) {
	const x = planning.record(p);
	if (!x) return { mark: '', fresh: 0, label: `${t().page(p)}: ${t().plan.notIn}` };
	const last = lastPass(x);
	const age = last ? Math.min(1, (planning.today - last.day) / planning.plan!.pace) : 1;
	const mark = markOf(x);
	const when = last ? whenDay(last.day - planning.today) : t().plan.never;
	return {
		mark,
		fresh: Math.round(92 - 80 * age),
		label: [`${t().page(p)}: ${t().plan.marks[mark]}`, when, due.has(p) && t().plan.due]
			.filter(Boolean)
			.join(', '),
	};
}
function onkeydown(e: KeyboardEvent) {
	const by = { ArrowLeft: 1, ArrowRight: -1, ArrowDown: 20, ArrowUp: -20 }[e.key];
	const p = Number((e.target as HTMLElement).dataset.p);
	if (!by || !p) return;
	e.preventDefault();
	el.querySelector<HTMLElement>(`[data-p="${Math.max(1, Math.min(PAGES, p + by))}"]`)?.focus();
}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="map" role="group" aria-label={t().plan.map} dir="rtl" bind:this={el} {onkeydown}>
	{#each rows as [juz, pages] (juz)}
		<div class="juz">
			<span aria-hidden="true">{num(juz)}</span>
			{#each pages as { p } (p)}
				{const x = $derived(look(p))}
				<button
					type="button"
					class={[x.mark, { known: x.mark, due: due.has(p), on: on === p }]}
					style:--fresh="{x.fresh}%"
					data-p={p}
					tabindex={p === (on ?? planning.pages[0] ?? 1) ? 0 : -1}
					aria-label={x.label}
					aria-pressed={on === p}
					onclick={() => pick(p)}
				></button>
			{/each}
		</div>
	{/each}
</div>

<style>
.map {
	flex: 1 0 auto;
	display: flex;
	flex-direction: column;
	gap: 3px;
	min-height: 420px;
	padding: 4px 12px;
}
.juz {
	flex: 1;
	display: flex;
	gap: 2px;
}
span {
	flex: 0 0 26px;
	align-self: center;
	text-align: center;
	font-size: 0.75rem;
	line-height: 1;
	color: var(--soft);
}
button {
	position: relative;
	flex: 1;
	min-height: 11px;
	border: 1px solid var(--line);
	border-radius: 2px;
	overflow: hidden;
}
.known {
	border-color: transparent;
	background: color-mix(in oklab, var(--here) var(--fresh), var(--paper));
}
.shaky::after,
.weak::after {
	content: "";
	position: absolute;
	inset: auto 0 0;
	height: 45%;
	border-top: 1px solid var(--paper);
	background: var(--weak);
}
.shaky::after {
	inset-inline-end: 50%;
}
.due {
	border: 1.5px solid var(--ink);
}
.on {
	z-index: 1;
	outline: 2px solid var(--there);
	outline-offset: 1px;
}
@media (forced-colors: active) {
	.known {
		forced-color-adjust: none;
	}
}
</style>
