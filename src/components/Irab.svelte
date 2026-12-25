<script lang="ts">
import { t } from '../lib/i18n.ts';
import type { Selection } from '../lib/notes.svelte.ts';
import More from './More.svelte';

let { s }: { s: Selection } = $props();
</script>

{#if s.w.i}<p class="body" lang="ar" dir="rtl">{s.w.i}</p>{/if}
{#if s.v.ir.length}
	<More label={t().full}>
		<dl lang="ar" dir="rtl">
			{#each s.v.ir as [words, irab, i]}
				<div class={{ me: i === s.wi }}><dt>{words}</dt><dd>{irab}</dd></div>
			{/each}
		</dl>
	</More>
{/if}
