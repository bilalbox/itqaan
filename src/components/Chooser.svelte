<script lang="ts">
import { play } from '../lib/cues.ts';
import { ref, t } from '../lib/i18n.ts';
import { noWaqf, plain } from '../lib/lookalikes.ts';
import { chooser, dismiss } from '../lib/menu.svelte.ts';
import { playFrom, playWords } from '../lib/qari.svelte.ts';
import { about, type Check } from '../lib/recitation.ts';
import { answer, hideFrom, revealTo, showRule, takeBack } from '../lib/review.ts';

/** the words of a possible slip, as they are recited */
function hear(c: Check) {
	const [k, i] = c.prev[0].id.split('/');
	void playWords(k, Number(i), c.prev.length);
}
</script>

{#if chooser.now}
	{const m = $derived(chooser.now)}
	<div id="chooser" role="dialog" aria-labelledby={chooser.now.kind === 'check' ? 'what' : undefined} style={chooser.style}>
		{#if m.kind === 'ask'}
			{#each m.opts as r}
				{const right = $derived(plain(r) === plain(m.q.m.here))}
				<button
					class={['opt', { yes: m.picked && right, no: m.picked && plain(m.picked) === plain(r) && !right }]}
					lang="ar"
					onclick={() => answer(r)}>{plain(r)}{#if m.picked && !right}<small>{ref(r)}</small>{/if}</button
				>
			{/each}
			{#if m.picked && plain(m.picked) !== plain(m.q.m.here)}
				<button class="opt why" onclick={showRule}>{t().rule}</button>
			{/if}
		{:else if m.kind === 'reveal'}
			<button class="opt do" data-r="upTo" onclick={() => revealTo(m.k)}>{t().upTo}</button>
			<button class="opt do" data-r="from" onclick={() => hideFrom(m.k)}>{t().from}</button>
			<button class="opt do" data-r="play" onclick={() => { void playFrom(m.k); dismiss(); }}>{t().play}</button>
		{:else}
			{const c = $derived(m.check)}
			{const what = $derived(about(c))}
			<h2 id="what" class={['what', { sound: c.sound }]}>{t().about[what]}</h2>
			<p class="ask">
				{#if c.sound && !c.sound.heard}
					{t().noLetter} <b lang="ar">{c.sound.was}</b>
				{:else if c.sound || c.alt}
					{t().heardAs} <b lang="ar">{c.sound ? c.sound.heard : noWaqf(c.alt!)}</b>{t().here} <b lang="ar">{c.sound ? c.sound.was : noWaqf(m.here)}</b>
				{:else}
					{t().unheard} <b lang="ar">{noWaqf(m.here)}</b>
				{/if}
			</p>
			<button class="opt do" data-r="fine" onclick={takeBack}>{t().fine}</button>
			<button class="opt do" data-r="qari" onclick={() => hear(c)}>{t().playWords}</button>
			{#if c.alt}<button class="opt do" data-r="rule" onclick={showRule}>{t().rule}</button>{/if}
			{#if what === 'skip' || what === 'swap'}<button class="opt do" data-r="ping" onclick={() => play([what])}>{t().ping}</button>{/if}
		{/if}
	</div>
{/if}
