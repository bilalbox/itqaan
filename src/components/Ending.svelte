<!-- How a recitation went: sentences to change, as Voice mode's setup is. Only pages in doubt are named, and one tap accepts them all. -->
<script lang="ts">
import { by, num, pagesN, t } from '../lib/i18n.ts';
import { type Firmness, suggest, type Waiting } from '../lib/passes.ts';
import { planning } from '../lib/planning.svelte.ts';
import { prefs } from '../lib/prefs.svelte.ts';
import { keepPasses } from '../lib/review.ts';
import Icon from './Icon.svelte';

const MARKS: readonly Firmness[] = ['firm', 'shaky', 'weak'];
/** what the reader has changed; the rest is as suggested */
let said = $state<Record<number, Firmness>>({});
/** recited elsewhere: how many of the pages that are due */
let reached = $state(planning.asked.length);

const elsewhere = $derived(planning.asked.some((x) => x.how === 'elsewhere'));
const pages = $derived(elsewhere ? planning.asked.slice(0, reached) : planning.asked);
const doubted = $derived(pages.filter((x) => said[x.p] || suggest(x.misses) !== 'firm'));
const well = $derived(pages.filter((x) => !doubted.includes(x)));
const heard = $derived(pages.some((x) => x.misses.words + x.misses.sounds > 0));
const portion = $derived(planning.due.portion.length);

function why({ misses: m }: Waiting) {
	const { peeks, words, sounds } = t().plan;
	return [m.peeks && peeks(m.peeks), m.words && words(m.words), m.sounds && sounds(m.sounds)]
		.filter(Boolean)
		.join(by('، ', ', '));
}
const reachedText = (n: number) =>
	n === planning.asked.length ? t().plan.reachedAll(pagesN(n)) : t().plan.upTo(planning.asked[n - 1].p);
const keep = () => keepPasses(new Map(pages.map((x) => [x.p, said[x.p] ?? suggest(x.misses)])));
const focus = (el: HTMLElement) => el.focus({ preventScroll: true });
</script>

<div id="ending" role="dialog" aria-modal="true" aria-label={t().plan.waits(pagesN(pages.length))} lang={prefs.lang} dir={by('rtl', 'ltr')} tabindex="-1" {@attach focus}>
	<button type="button" class="later" aria-label={t().plan.later} onclick={() => planning.later()}><Icon name="close" /></button>
	<div class="say">
		{#if elsewhere}
			<p>
				{t().plan.reached}
				<!-- the longest of the answers: a select cannot go on to a second line, so with large text what it says is written under it -->
				<span class="long"
					><span aria-hidden="true">{reachedText(reached)}</span><select aria-label={t().plan.reached} bind:value={reached}>
						<option value={planning.asked.length}>{reachedText(planning.asked.length)}</option>
						{#each planning.asked.slice(0, portion) as x, i (x.p)}{#if i + 1 < planning.asked.length}<option value={i + 1}>{reachedText(i + 1)}</option>{/if}{/each}
					</select></span
				>.
			</p>
		{:else if well.length}<p>{t().plan.well(pagesN(well.length))}</p>{/if}
		{#each doubted as x (x.p)}
			<p>
				{t().plan.was(t().page(x.p))}
				<select data-p={x.p} aria-label={t().page(x.p)} value={said[x.p] ?? suggest(x.misses)} onchange={(e) => (said[x.p] = e.currentTarget.value as Firmness)}>
					{#each MARKS as m (m)}<option value={m}>{t().plan.marks[m]}</option>{/each}
				</select>.
				{#if why(x)}<small>{why(x)}</small>{/if}
			</p>
		{/each}
		{#if well.length}
			<p>
				<select
					class="other"
					aria-label={t().plan.another}
					value=""
					onchange={(e) => {
						said[Number(e.currentTarget.value)] = 'shaky';
						e.currentTarget.value = '';
					}}
				>
					<option value="">{t().plan.another}</option>
					{#each well as x (x.p)}<option value={x.p}>{num(x.p)}</option>{/each}
				</select>
			</p>
		{/if}
		{#if heard}<p class="fine">{t().vm.mayBeWrong}</p>{/if}
	</div>
	<button type="button" class="keep" onclick={keep}>{t().plan.keep}</button>
</div>

<style>
#ending {
	position: fixed;
	z-index: 9;
	inset: 0;
	display: flex;
	flex-direction: column;
	padding: calc(var(--top) + 60px) max(24px, 50vw - 280px) calc(var(--bot) + 16px);
	background: var(--paper);
	outline: 0;
}
.later {
	position: absolute;
	top: calc(var(--top) + 8px);
	inset-inline-end: 8px;
	display: grid;
	place-items: center;
	width: 44px;
	height: 44px;
	opacity: 0.75;
}
.say {
	flex: 1;
	min-height: 0;
	align-content: safe center;
	overflow-y: auto;
	/* what scrolls cuts off what is drawn around a choice: room for the focus */
	margin-inline: -6px;
	padding-inline: 6px;
	font-size: clamp(1.4rem, 6vw, 1.9rem);
	line-height: 1.75;
}
p {
	margin: 0 0 0.4em;
}
small,
.fine {
	display: block;
	font-size: 0.875rem;
	line-height: 1.5;
	color: var(--soft);
}
select {
	appearance: none;
	max-width: 100%;
	padding: 0 0.1em;
	border: 0;
	border-bottom: 2px solid var(--here);
	border-radius: 0;
	background: none;
	color: var(--here);
	font: inherit;
	line-height: 1.35;
	field-sizing: content;
	cursor: pointer;
}
.long {
	position: relative;
	display: inline-block;
	max-width: calc(100% - 0.4em); /* the full stop stays beside it */
	padding: 0 0.1em;
	border-bottom: 2px solid var(--here);
	color: var(--here);
	line-height: 1.35;
}
.long select {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	opacity: 0;
}
.long:has(select:focus-visible) {
	outline: 2px solid var(--here);
	outline-offset: 2px;
	border-radius: 6px;
}
.other {
	min-height: 44px;
	font-size: 1.0625rem;
	border-bottom-width: 1px;
}
option {
	font-size: 1rem;
	background: var(--raised);
	color: var(--ink);
}
.keep {
	flex: none;
	min-height: 60px;
	border-radius: 16px;
	background: var(--here);
	color: var(--paper);
	font-size: 1.1875rem;
	font-weight: 600;
}
</style>
