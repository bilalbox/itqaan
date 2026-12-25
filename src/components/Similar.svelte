<script lang="ts">
import { num, t } from '../lib/i18n.ts';
import { spanOf } from '../lib/lookalikes.ts';
import type { Selection } from '../lib/notes.svelte.ts';
import type { LookAlike } from '../lib/types.ts';
import More from './More.svelte';
import Spot from './Spot.svelte';

let { s }: { s: Selection } = $props();
const all = $derived.by(() => {
	const hit = s.v.mt.filter((m) => spanOf(m).includes(s.wi)).sort((a, b) => b.score - a.score);
	const rest = s.v.mt.filter((m) => !hit.includes(m));
	const told = new Set<string>(); // the same rule often covers several look-alikes: give it once
	const withNote = (m: LookAlike) => {
		const fresh = m.notes.filter((n) => !told.has(n[0]));
		for (const n of fresh) told.add(n[0]);
		return { m, note: fresh[0] as [string, string] | undefined };
	};
	return { hit: hit.map(withNote), rest: rest.map(withNote) };
});
</script>

{#each all.hit as x}<Spot {...x} />{/each}
{#if all.hit.length && all.rest.length}
	<More label={`${t().others} (${num(all.rest.length)})`}>{#each all.rest as x}<Spot {...x} />{/each}</More>
{:else}
	{#each all.rest as x}<Spot {...x} />{/each}
{/if}
{#if s.v.mt.some((m) => m.notes.length)}<p class="src">{t().srcS}</p>{/if}
