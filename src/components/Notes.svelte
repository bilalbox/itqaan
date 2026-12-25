<script lang="ts">
import { els } from '../lib/dom.ts';
import { t } from '../lib/i18n.ts';
import { facetsOf, notes, type Selection } from '../lib/notes.svelte.ts';
import { prefs } from '../lib/prefs.svelte.ts';
import { handle, showFacet } from '../lib/surface.ts';
import type { Facet } from '../lib/types.ts';
import Irab from './Irab.svelte';
import Similar from './Similar.svelte';
import Tafsir from './Tafsir.svelte';
import Word from './Word.svelte';
</script>

{#snippet tabs(s: Selection)}
	<div class="tabs" role="tablist">
		{#each facetsOf(s) as f}
			<button
				role="tab"
				data-f={f}
				class={{ hot: f === 'similar' && s.hot }}
				aria-selected={f === notes.facet}
				onclick={() => showFacet(f)}>{t()[f]}</button
			>
		{/each}
	</div>
{/snippet}

{#snippet facet(f: Facet, s: Selection)}
	{#if f === 'word'}
		<Word {s} />
	{:else if f === 'ayah'}
		<Tafsir {s} />
		<h3>{t().irab}</h3>
		<Irab {s} />
		<p class="src">{t().srcA}</p>
	{:else}
		<Similar {s} />
	{/if}
{/snippet}

<!-- surface.ts opens it, places it and puts it away; while folded into a page it stands inside that page -->
<div bind:this={els.home}>
	<div id="surface" role="dialog" tabindex="-1" hidden bind:this={els.surface} {@attach handle}>
		{#key notes.view}
			{#if notes.view}
				{const s = $derived(notes.view)}
				{#if prefs.notes === 'sheet'}
					<div class="grab">{@render tabs(s)}</div>
					<div class="panes">
						{#each facetsOf(s) as f}<div class="pane" data-f={f}><div>{@render facet(f, s)}</div></div>{/each}
					</div>
				{:else if prefs.notes === 'card'}
					{#key notes.facet}<div class="scroll">{@render facet(notes.facet, s)}</div>{/key}
					{@render tabs(s)}
				{:else}
					<section data-f="word"><Word {s} brief /></section>
					<section data-f="ayah"><h3>{t().meaning}</h3><Tafsir {s} /></section>
					<section data-f="ayah"><h3>{t().irab}</h3><Irab {s} /></section>
					{#if s.v.mt.length}<section data-f="similar"><h3>{t().similar}</h3><Similar {s} /></section>{/if}
				{/if}
			{/if}
		{/key}
	</div>
</div>
