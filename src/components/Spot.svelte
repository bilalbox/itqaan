<script lang="ts">
import { t } from '../lib/i18n.ts';
import { isLong } from '../lib/lookalikes.ts';
import type { LookAlike } from '../lib/types.ts';
import More from './More.svelte';
import Row from './Row.svelte';

/** note: its rule, unless it was already given further up */
let { m, note }: { m: LookAlike; note: [string, string] | undefined } = $props();
const named = $derived(note !== undefined && /^\s*ال?ض[اوب]*ابط/.test(note[0])); // it calls itself a rule
</script>

<div class="spot-item">
	<div class={['cmp', { long: isLong(m) }]}>
		<Row r={m.here} here />
		{#each m.there as r}<Row {r} />{/each}
	</div>
	{#if note}
		<p class="rule" lang="ar" dir="rtl">{#if !named}<b>{t().rule}</b>&ensp;{/if}{note[0]}</p>
		{#if note[1]}<More label={t().why}><p class="rule" lang="ar" dir="rtl">{note[1]}</p></More>{/if}
	{/if}
</div>
