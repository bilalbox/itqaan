<!-- The 60 aḥzāb under their ajzāʾ, each with the words it begins with. It opens at the one being read. -->
<script lang="ts">
import { tick } from 'svelte';
import { following, mushafIndex, mushafText, pageOfAyah } from '../lib/data.ts';
import { refOf, t } from '../lib/i18n.ts';
import { noWaqf } from '../lib/lookalikes.ts';
import { HIZB, standing } from '../lib/parts.ts';

let { at, pick }: { at: string; pick: (k: string) => void } = $props();
const rows = mushafIndex().juz.map((k, i) => ({ juz: i + 1, k: k.join(':'), hizbs: [i * 2 + 1, i * 2 + 2] }));
const here = $derived(standing(at).hizb);
let words = $state.raw<Map<string, string[]> | null>(null);
// without a connection they may not be there: the sura and ayah still are
mushafText().then(
	(x) => {
		words = x.words;
	},
	() => {},
);
/** Enough words to know it by: a sura may begin with an ayah of one. */
function opening(start: string) {
	const out: string[] = [];
	for (let k: string | null = start; words && k && out.length < 5; k = following(k))
		out.push(...words.get(k)!);
	return noWaqf(out.slice(0, 7).join(' ')).replace('۞', '').trim();
}

/** the list scrolls, whichever holds it */
function reveal(el: HTMLElement) {
	void tick().then(() => el.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' }));
}
</script>

<div class="parts" {@attach reveal}>
	{#each rows as { juz, k, hizbs } (juz)}
		<button type="button" class="go part" onclick={() => pick(k)}>
			<small></small><span>{t().juz(juz)}</span><small>{t().page(pageOfAyah(k))}</small>
		</button>
		{#each hizbs as n (n)}
			{const start = HIZB[n - 1]}
			<button type="button" class="go hizb" aria-current={n === here ? 'true' : undefined} onclick={() => pick(start)}>
				<span>{t().hizb(n)}</span>
				<span class="bit" lang="ar" dir="rtl">{opening(start)}</span>
				<small>{refOf(start)}<br />{t().page(pageOfAyah(start))}</small>
			</button>
		{/each}
	{/each}
</div>

<style>
.part {
	grid-template-columns: 0 minmax(0, 1fr) auto;
}
.hizb {
	grid-template-columns: 4.25rem minmax(0, 1fr) auto;
	column-gap: 10px;
	min-height: 56px;
}
.hizb .bit {
	grid-column: 2;
}
.hizb small {
	text-align: end;
	line-height: 1.5;
}
</style>
