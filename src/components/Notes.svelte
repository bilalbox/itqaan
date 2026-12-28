<script lang="ts">
import { els } from '../lib/dom.ts';
import { by, t } from '../lib/i18n.ts';
import { facetsOf, notes, type Selection } from '../lib/notes.svelte.ts';
import { prefs } from '../lib/prefs.svelte.ts';
import { playFrom } from '../lib/qari.svelte.ts';
import { close, handle, showFacet } from '../lib/surface.ts';
import type { Facet } from '../lib/types.ts';
import Icon from './Icon.svelte';
import Irab from './Irab.svelte';
import Similar from './Similar.svelte';
import Tafsir from './Tafsir.svelte';
import Word from './Word.svelte';

/** Between the tabs the arrows go from one to the next, and do not turn the page. */
function onkeydown(e: KeyboardEvent & { currentTarget: HTMLElement }) {
	const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=tab]')];
	const i = tabs.findIndex((x) => x.dataset.f === notes.facet);
	const onward = by('ArrowLeft', 'ArrowRight');
	const to = { [onward]: i + 1, [by('ArrowRight', 'ArrowLeft')]: i - 1, Home: 0, End: tabs.length - 1 }[
		e.key
	];
	if (to === undefined) return;
	e.preventDefault();
	e.stopPropagation();
	const tab = tabs.at(to % tabs.length)!;
	showFacet(tab.dataset.f as Facet);
	tab.focus({ preventScroll: true });
}
</script>

{#snippet tabs(s: Selection)}
	<div class="tabs" role="tablist" tabindex="-1" {onkeydown}>
		{#each facetsOf(s) as f}
			<button
				role="tab"
				id="tab-{f}"
				aria-controls="pane-{f}"
				tabindex={f === notes.facet ? 0 : -1}
				data-f={f}
				class={{ hot: f === 'similar' && s.hot }}
				aria-selected={f === notes.facet}
				onclick={() => showFacet(f)}>{t()[f]}</button
			>
		{/each}
	</div>
{/snippet}

{#snippet play(s: Selection)}
	<button
		class="play"
		aria-label={t().play}
		title={t().play}
		onclick={() => {
			close();
			void playFrom(s.k);
		}}><Icon name="play" /></button
	>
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

<!-- surface.ts opens it, places it and puts it away -->
<div id="surface" role="dialog" tabindex="-1" lang={prefs.lang} dir={by('rtl', 'ltr')} hidden bind:this={els.surface} {@attach handle}>
	{#key notes.view}
		{#if notes.view}
			{const s = $derived(notes.view)}
			<div class="grab">{@render tabs(s)}{@render play(s)}</div>
			<div class="panes">
				{#each facetsOf(s) as f}<div class="pane" data-f={f} id="pane-{f}" role="tabpanel" aria-labelledby="tab-{f}" tabindex="0" inert={f !== notes.facet}><div>{@render facet(f, s)}</div></div>{/each}
			</div>
		{/if}
	{/key}
</div>
