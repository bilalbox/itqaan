<!-- The screens of the review plan, over home: what is due today, the map of every page, and the setup. -->
<script lang="ts">
import { tick } from 'svelte';
import { portionName, suraOfPage } from '../lib/due.ts';
import { closePlan, openPlan } from '../lib/home.ts';
import { by, pagesN, t, whenDay } from '../lib/i18n.ts';
import { lastPass, markOf } from '../lib/passes.ts';
import { planning } from '../lib/planning.svelte.ts';
import { PAGES, prefs } from '../lib/prefs.svelte.ts';
import { recite, reciteAloud } from '../lib/review.ts';
import { canListen } from '../listen/model.svelte.ts';
import Icon from './Icon.svelte';
import PageMap from './PageMap.svelte';
import PlanSetup from './PlanSetup.svelte';

let on = $state<number | null>(null);
let title = $state<HTMLElement>();
const names = $derived({ today: t().plan.today, map: t().plan.map, setup: t().plan.what });
/** a plan cleared in another tab leaves nothing to show but the setup */
const screen = $derived(planning.screen && !planning.plan ? 'setup' : planning.screen);

$effect(() => {
	if (!screen) return;
	on = null;
	void tick().then(() => title?.focus({ preventScroll: true }));
});
const when = (p: number) => {
	const last = lastPass(planning.plan!.pages[p]);
	return last ? whenDay(last.day - planning.today) : t().plan.never;
};
</script>

{#snippet detail(p: number)}
	{const x = $derived(planning.record(p))}
	<div class="detail">
		<header>
			<button type="button" aria-label={t().plan.pageBefore} disabled={p === 1} onclick={() => (on = p - 1)}><Icon name={by('prev', 'next')} /></button>
			<b role="status">{t().page(p)} <small>{suraOfPage(p)}</small></b>
			<button type="button" aria-label={t().plan.pageAfter} disabled={p === PAGES} onclick={() => (on = p + 1)}><Icon name={by('next', 'prev')} /></button>
		</header>
		{#if x}
			<p>
				{t().plan.marks[markOf(x)]}{#if x.back}{' '}<small>· {t().plan.returns(whenDay(Math.max(0, x.back.due - planning.today)))}</small>{/if}
			</p>
			<ol>
				{#each x.passes.slice(-4).reverse() as e, i (i)}
					<li><span>{whenDay(e.day - planning.today)}</span><span>{t().plan.hows[e.how]}</span><span>{t().plan.marks[e.firmness]}</span></li>
				{:else}<li><span>{t().plan.never}</span></li>{/each}
			</ol>
			<button type="button" class="quiet" onclick={() => recite([p])}>{t().plan.thisPage}</button>
		{:else}<p>{t().plan.notIn}</p>{/if}
	</div>
{/snippet}

{#if screen}
	<section id="plan" aria-labelledby="plan-title" lang={prefs.lang} dir={by('rtl', 'ltr')} inert={planning.asking}>
		<header class="top">
			<h1 id="plan-title" tabindex="-1" bind:this={title}>{names[screen]}</h1>
			<button type="button" aria-label={t().close} onclick={() => (screen === 'map' ? openPlan('today') : closePlan())}><Icon name="close" /></button>
		</header>
		{#if screen === 'setup'}<PlanSetup />
		{:else if screen === 'map'}
			<div class="scrolls">
				<PageMap {on} pick={(p) => (on = on === p ? null : p)} />
				<p class="legend">
					<span>{t().plan.today}<i class="ramp"></i>{t().plan.rotationAgo}</span>
					<span><i class="half"></i>{t().plan.marks.shaky}</span>
					<span><i class="full"></i>{t().plan.marks.weak}</span>
					<span><i class="due"></i>{t().plan.due}</span>
				</p>
			</div>
			{#if on}{@render detail(on)}{/if}
		{:else}
			<ul>
				{#if planning.due.portion.length}
					<li><b>{portionName(planning.due.portion)}</b><small>{pagesN(planning.due.portion.length)} · {when(planning.due.portion[0])}</small></li>
				{/if}
				{#each planning.due.weak as p (p)}
					<li><span>{t().page(p)} <small>{suraOfPage(p)}</small></span><small>{t().plan.marks.weak} · {when(p)}</small></li>
				{/each}
				{#if !planning.pages.length}<li class="over">{t().plan.done}</li>{/if}
			</ul>
			<div class="go-on">
				{#if planning.pages.length}
					<button type="button" class="main" onclick={() => recite(planning.pages)}>{t().plan.recite}</button>
					{#if canListen}<button type="button" class="quiet" onclick={() => reciteAloud(planning.pages)}>{t().plan.aloud}</button>{/if}
					<button type="button" class="quiet" onclick={() => planning.elsewhere()}>{t().plan.elsewhere}<small>{t().plan.elsewhereHint}</small></button>
				{/if}
				<span><button type="button" class="quiet" onclick={() => openPlan('map')}>{t().plan.map}</button><button type="button" class="quiet" onclick={() => openPlan('setup')}>{t().plan.change}</button></span>
			</div>
		{/if}
	</section>
{/if}

<style>
#plan {
	position: fixed;
	z-index: 7;
	inset: 0;
	display: flex;
	flex-direction: column;
	padding: var(--top) max(0px, 50vw - 280px) var(--bot);
	background: var(--paper);
}
.top {
	flex: none;
	display: flex;
	align-items: center;
	min-height: 54px;
	padding-inline: 18px 8px;
}
h1 {
	flex: 1;
	margin: 0;
	font-size: 1.125rem;
	font-weight: 600;
	outline: 0;
}
header button {
	display: grid;
	place-items: center;
	width: 44px;
	height: 44px;
}
small {
	font-size: 0.8125rem;
	font-weight: 400;
	color: var(--soft);
}
ul,
ol {
	margin: 0;
	padding: 0;
	list-style: none;
}
ul {
	flex: 1;
	min-height: 0;
	overflow-y: auto;
	padding: 0 18px;
}
ul li {
	display: flex;
	justify-content: space-between;
	align-items: baseline;
	gap: 12px;
	padding: 10px 0;
	border-bottom: 1px solid var(--line);
}
b {
	font-weight: 600;
}
li b::first-letter {
	text-transform: uppercase;
}
.over {
	color: var(--soft);
}
#plan :global(.go-on) {
	flex: none;
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 10px 18px 14px;
}
.go-on span {
	display: flex;
	justify-content: center;
	gap: 12px;
}
#plan :global(.main) {
	min-height: 56px;
	border-radius: 14px;
	background: var(--here);
	color: var(--paper);
	font-size: 1.0625rem;
	font-weight: 600;
}
#plan :global(button:disabled) {
	opacity: 0.4;
	cursor: default;
}
.quiet {
	min-height: 44px;
	padding: 0 10px;
	color: var(--here);
}
.quiet small {
	display: block;
	line-height: 1.3;
}
.scrolls {
	flex: 1;
	min-height: 0;
	display: flex;
	flex-direction: column;
	overflow-y: auto;
}
.legend {
	flex: none;
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: 0 14px;
	margin: 0;
	padding: 4px 12px;
	font-size: 0.75rem;
	color: var(--soft);
}
.legend span {
	display: inline-flex;
	align-items: center;
	gap: 5px;
}
i {
	--mid: color-mix(in oklab, var(--here) 40%, var(--paper));
	width: 13px;
	height: 13px;
	border-radius: 2px;
	background: var(--mid);
}
.ramp {
	width: 44px;
	background: linear-gradient(90deg, var(--here), color-mix(in oklab, var(--here) 12%, var(--paper)));
}
[dir="rtl"] .ramp {
	scale: -1 1;
}
.half,
.full {
	background:
		linear-gradient(var(--weak), var(--weak)) 100% 100% / 50% 50% no-repeat,
		var(--mid);
}
.full {
	background-size:
		100% 50%,
		auto;
}
.legend .due {
	border: 1.5px solid var(--ink);
	background: none;
}
.detail {
	flex: none;
	padding: 4px 18px 10px;
	border-top: 1px solid var(--line);
	background: var(--raised);
}
.detail header {
	display: flex;
	align-items: center;
	text-align: center;
}
.detail b {
	flex: 1;
}
.detail p {
	margin: 0;
}
.detail .quiet {
	padding: 0;
	font-weight: 600;
}
ol {
	font-size: 0.875rem;
	color: var(--soft);
}
ol li {
	display: grid;
	grid-template-columns: 1.2fr 1.4fr 1fr;
}
</style>
