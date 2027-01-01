<!-- Choose one end of the Voice mode range. Search matches by number or surah name, including mid-page surahs. -->
<script lang="ts">
import { ayatOf, mushafIndex, pageOfAyah } from '../lib/data.ts';
import { by, num, refOf, suraName, t } from '../lib/i18n.ts';
import { MAX, prefs } from '../lib/prefs.svelte.ts';
import { ayahCount, ayatIn, endOf, foldSearch, hizbOf, juzOf, startOf } from '../lib/range.ts';
import type { Unit } from '../lib/types.ts';
import { voice } from '../lib/voice.svelte.ts';

let { side, onclose }: { side: 'from' | 'to' | 'a0' | 'a1'; onclose: () => void } = $props();
let q = $state('');
let box: HTMLDialogElement | undefined = $state();
let find: HTMLInputElement | undefined = $state();

const ayahSide = $derived(side === 'a0' || side === 'a1');
const surah = $derived(side === 'a0' ? voice.range.from : voice.range.to);
const current = $derived(
	side === 'from'
		? voice.range.from
		: side === 'to'
			? voice.range.to
			: side === 'a0'
				? voice.range.a0
				: voice.range.a1,
);
const title = $derived(ayahSide ? t().ayah : side === 'from' ? t().vm.from : t().vm.to);

interface Row {
	n: number;
	name: string;
	hint: string;
	/** what it is found by, folded */
	find: string;
}

/** Both names of every surah this stretch touches, so a page or ḥizb can be found by a surah that starts mid-page. */
function namesIn(keys: string[]) {
	const seen: number[] = [];
	const names: string[] = [];
	const surahs = mushafIndex().surahs;
	for (const k of keys) {
		const s = Number(k.split(':')[0]);
		if (seen.includes(s)) continue;
		seen.push(s);
		names.push(surahs[s - 1][0], surahs[s - 1][1]);
	}
	return names.join(' ');
}

function landmark(unit: Unit, n: number, edge: 'start' | 'end' = 'start') {
	const key = edge === 'end' ? endOf(unit, n) : startOf(unit, n);
	if (!key) return '';
	const bits = [refOf(key)];
	if (unit !== 'juz') bits.push(`${t().vm.units.juz} ${num(juzOf(key))}`);
	if (unit === 'page' || unit === 'sura') bits.push(`${t().vm.units.hizb} ${num(hizbOf(key))}`);
	if (unit !== 'page') bits.push(t().page(pageOfAyah(key)));
	return bits.join(' · ');
}

/** Every row there is: not made again for each letter typed. */
const all = $derived.by(() => {
	const out: Row[] = [];
	if (ayahSide) {
		for (let n = 1; n <= ayahCount(surah); n++) {
			const k = `${surah}:${n}`;
			const hint = `${t().page(pageOfAyah(k))} · ${t().vm.units.juz} ${num(juzOf(k))}`;
			out.push({ n, name: t().vm.ayah(n), hint, find: `${n} ${t().vm.ayah(n)}` });
		}
	} else if (voice.range.unit === 'sura') {
		for (let n = 1; n <= 114; n++) {
			const hint = landmark('sura', n);
			out.push({
				n,
				name: `${num(n)}  ${suraName(n)}`,
				hint,
				find: `${n} ${namesIn([`${n}:1`])} ${hint}`,
			});
		}
	} else {
		const unit = voice.range.unit;
		const edge = side === 'to' ? 'end' : 'start';
		for (let n = 1; n <= MAX[unit]; n++) {
			const hint = landmark(unit, n, edge);
			const keys = unit === 'page' ? ayatOf(n) : ayatIn({ unit, from: n, to: n, a0: 1, a1: 1 });
			out.push({ n, name: `${t().vm.units[unit]} ${num(n)}`, hint, find: `${n} ${hint} ${namesIn(keys)}` });
		}
	}
	for (const r of out) r.find = foldSearch(r.find);
	return out;
});
const rows = $derived.by(() => {
	const needle = foldSearch(q);
	return needle ? all.filter((r) => r.find.includes(needle)) : all;
});

/** Closed as a dialog is, and not only taken away, so that the focus goes back to what opened it. */
const shut = () => box?.close();
function choose(n: number) {
	voice.pickEnd(side, n);
	shut();
}

function backdropClick(e: MouseEvent) {
	if (!box || 'closedBy' in HTMLDialogElement.prototype || e.target !== box) return;
	const r = box.getBoundingClientRect();
	const inside = e.clientY >= r.top && e.clientY <= r.bottom && e.clientX >= r.left && e.clientX <= r.right;
	if (!inside) shut();
}

$effect(() => {
	if (!box) return;
	if (!box.open) box.showModal();
	find?.focus();
	box.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'center' });
});
</script>

<dialog
	bind:this={box}
	class="vpick"
	lang={prefs.lang}
	dir={by('rtl', 'ltr')}
	aria-labelledby="vpick-title"
	{...({ closedby: 'any' } as Record<string, string>)}
	onclose={onclose}
	onkeydown={(e) => {
		if (e.key !== 'Escape') return;
		e.preventDefault(); // or it would only empty the search
		shut();
	}}
	onclick={backdropClick}
>
	<div class="sheet">
		<div class="top">
			<h2 id="vpick-title">{title}</h2>
			<button type="button" class="done" onclick={shut}>{t().done}</button>
		</div>
		<label class="find">
			<span>{t().vm.findRange}</span>
			<input bind:this={find} bind:value={q} type="search" name="find" autocomplete="off" />
		</label>
		<ul>
			{#each rows as r (r.n)}
				<li>
					<button type="button" aria-current={r.n === current ? 'true' : undefined} onclick={() => choose(r.n)}>
						<b>{r.name}</b>
						<span>{r.hint}</span>
					</button>
				</li>
			{:else}
				<li class="none-row">{t().vm.nothingByName}</li>
			{/each}
		</ul>
	</div>
</dialog>

<style>
.vpick {
	width: min(100%, 560px);
	max-width: 100%;
	height: 100dvh;
	max-height: 100dvh;
	margin: 0 auto;
	padding: 0;
	border: 0;
	background: var(--paper);
	color: var(--ink);
}
.vpick::backdrop {
	background: var(--veil);
}
.sheet {
	height: 100%;
	display: flex;
	flex-direction: column;
	padding: calc(var(--top) + 16px) 16px calc(var(--bot) + 8px);
}
.top {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 12px;
}
h2 {
	margin: 0;
	font-size: 1.5rem;
	font-weight: 600;
}
.done {
	min-height: 44px;
	padding: 0 8px;
	color: var(--here);
	font-weight: 600;
}
.find {
	display: grid;
	gap: 4px;
	margin: 12px 0;
	color: var(--soft);
	font-size: 0.95rem;
}
.find input {
	min-height: 48px;
	padding: 0 12px;
	border: 1px solid var(--line);
	border-radius: 12px;
	background: var(--raised);
	color: var(--ink);
	font: inherit;
	font-size: 1.05rem;
}
ul {
	list-style: none;
	margin: 0;
	padding: 0;
	overflow: auto;
}
/* there can be 604: only those in sight are laid out */
li {
	content-visibility: auto;
	contain-intrinsic-size: auto 75px;
}
li button {
	width: 100%;
	min-height: 64px;
	padding: 8px 4px;
	display: grid;
	gap: 2px;
	text-align: start;
	border-bottom: 1px solid var(--line);
}
/* inside: the list and each row cut off what is drawn around them */
li button:focus-visible {
	outline-offset: -2px;
}
li button[aria-current='true'] {
	background: var(--here-wash);
}
b {
	font-size: 1.25rem;
	font-weight: 600;
}
span {
	color: var(--soft);
	font-size: 0.95rem;
}
.none-row {
	padding: 24px 4px;
	color: var(--soft);
}
@media (forced-colors: active) {
	.vpick {
		outline: 1px solid CanvasText;
		outline-offset: -1px;
	}
	li button[aria-current='true'] {
		forced-color-adjust: none;
		background: Highlight;
		color: HighlightText;
	}
	li button[aria-current='true'] span {
		color: inherit;
	}
}
</style>
