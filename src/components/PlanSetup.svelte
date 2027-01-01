<!-- Setting the plan up, or changing it: what is memorised, how firm it is, and how often to go through it. -->
<script lang="ts">
import { mushafIndex } from '../lib/data.ts';
import { closePlan } from '../lib/home.ts';
import { daysN, num, pagesN, suraName, t } from '../lib/i18n.ts';
import { everything, extentOf, type Known, type KnownBy, knownFrom, tapped } from '../lib/knowing.ts';
import { markOf } from '../lib/passes.ts';
import { PACE, PACES, SLOWEST } from '../lib/plan.ts';
import { planning } from '../lib/planning.svelte.ts';

const had = planning.plan;
let by = $state<KnownBy>('juz');
let known = $state.raw<Known>(
	knownFrom(new Map(Object.entries(had?.pages ?? {}).map(([p, x]) => [Number(p), markOf(x)]))),
);
let pace = $state<number | null>(had?.pace ?? PACE);
let other = $state(!!had && !PACES.some((x) => x === had.pace));

const how = (n: number) => extentOf(known, by, n);
const said = (n: number) => {
	const x = how(n);
	return x === 'firm' || x === 'shaky' || x === 'weak' ? t().plan.marks[x] : t().plan.extent[x];
};
const good = $derived(pace !== null && Number.isInteger(pace) && pace >= 1 && pace <= SLOWEST);
const daily = $derived(good ? Math.max(1, Math.round(known.pages.size / pace!)) : 0);
function save() {
	planning.set(known.pages, pace!);
	closePlan();
}
</script>

<div class="setup">
	<p class="hint">{t().plan.whatHint}</p>
	<div class="seg" role="radiogroup" aria-label={t().plan.what}>
		{#each ['juz', 'sura'] as const as x (x)}
			<label><input type="radio" name="known-by" value={x} bind:group={by} /><span>{t().plan.by[x]}</span></label>
		{/each}
	</div>
	<div class="tiles" data-by={by}>
		{#each { length: by === 'juz' ? 30 : mushafIndex().surahs.length }, i (i)}
			{const n = i + 1}
			<button type="button" data-how={how(n)} data-n={n} aria-label="{by === 'juz' ? t().juz(n) : suraName(n)}: {said(n)}" onclick={() => (known = tapped(known, by, n))}>
				<b>{num(n)}</b>{#if by === 'sura'}<span>{suraName(n)}</span>{/if}
			</button>
		{/each}
	</div>
	{#if by === 'sura'}<p class="hint">{t().plan.shared}</p>{/if}
	<button type="button" class="all" onclick={() => (known = everything(known))}>{t().plan.all}</button>
	<p id="pace">{t().plan.pace}</p>
	<div class="seg" role="radiogroup" aria-labelledby="pace">
		{#each PACES as x (x)}
			<label><input type="radio" name="pace" checked={!other && pace === x} onchange={() => { other = false; pace = x; }} /><span>{daysN(x)}</span></label>
		{/each}
		<label><input type="radio" name="pace" checked={other} onchange={() => (other = true)} /><span>{t().plan.other}</span></label>
	</div>
	{#if other}
		<label class="own"><span>{t().plan.howMany}</span><input type="number" inputmode="numeric" min="1" max={SLOWEST} bind:value={pace} /></label>
	{/if}
	<p class="hint" role="status">{known.pages.size && good ? t().plan.daily(pagesN(daily)) : ''}</p>
</div>
<div class="go-on"><button type="button" class="main" disabled={!known.pages.size || !good} onclick={save}>{had ? t().plan.save : t().plan.start}</button></div>

<style>
.setup {
	flex: 1;
	min-height: 0;
	overflow: hidden auto;
	padding: 0 18px;
}
p {
	margin: 0.8rem 0 0.4rem;
}
.hint {
	margin: 0.4rem 0;
}
.seg {
	width: fit-content;
	max-width: 100%;
}
.seg input {
	position: absolute;
	opacity: 0;
	pointer-events: none;
}
.seg label:has(:focus-visible) {
	outline: 2px solid var(--here);
	outline-offset: 2px;
}
.tiles {
	display: grid;
	grid-template-columns: repeat(6, 1fr);
	gap: 6px;
	margin: 10px 0;
}
.tiles[data-by="sura"] {
	grid-template-columns: repeat(auto-fill, minmax(7.6rem, 1fr));
}
/* the names are shorter in Arabic */
:global(#plan[lang="ar"]) .tiles[data-by="sura"] {
	grid-template-columns: repeat(auto-fill, minmax(6.25rem, 1fr));
}
.tiles button {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 0.4em;
	min-height: 46px;
	padding: 2px 6px;
	border: 1px solid var(--line);
	border-radius: 9px;
	line-height: 1.3;
}
.tiles b {
	font-weight: 400;
}
.tiles span {
	flex: 1;
	text-align: start;
	font-size: 0.875rem;
}
.tiles[data-by="sura"] b {
	font-size: 0.75rem;
	opacity: 0.8;
}
.tiles [data-how="some"] {
	border: 1.5px dashed var(--here);
}
/* the foot, as on the map: half for shaky, all of it for weak, and a corner where they are not all alike */
.tiles :is([data-how="firm"], [data-how="shaky"], [data-how="weak"], [data-how="mixed"]) {
	--foot: 0%;
	border-color: transparent;
	background:
		linear-gradient(var(--weak), var(--weak)) 0 100% / var(--foot) 7px no-repeat,
		var(--here);
	color: var(--paper);
}
.tiles [data-how="shaky"] {
	--foot: 50% !important;
}
.tiles [data-how="weak"] {
	--foot: 100% !important;
}
.tiles [data-how="mixed"] {
	--foot: 15% !important;
}
.all {
	min-height: 44px;
	color: var(--here);
}
.own {
	display: flex;
	align-items: center;
	gap: 12px;
	margin-top: 8px;
}
.own input {
	width: 6em;
	min-height: 44px;
	padding: 0 10px;
	border: 1px solid var(--rule);
	border-radius: 9px;
	background: var(--raised);
	color: inherit;
	font: inherit;
}
@media (forced-colors: active) {
	.tiles :is([data-how="firm"], [data-how="shaky"], [data-how="weak"], [data-how="mixed"]) {
		forced-color-adjust: none;
		background:
			linear-gradient(HighlightText, HighlightText) 0 100% / var(--foot) 7px no-repeat,
			Highlight;
		color: HighlightText;
	}
}
</style>
