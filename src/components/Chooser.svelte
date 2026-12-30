<script lang="ts">
import { play } from '../lib/cues.ts';
import { by, ref, t } from '../lib/i18n.ts';
import { noWaqf, plain } from '../lib/lookalikes.ts';
import { chooser, dismiss } from '../lib/menu.svelte.ts';
import { cueOf } from '../lib/notices.ts';
import { prefs } from '../lib/prefs.svelte.ts';
import { playFrom, playWords } from '../lib/qari.svelte.ts';
import type { PossibleSlip } from '../lib/recitation.ts';
import { answer, hideFrom, revealTo, showRule, takeBack } from '../lib/review.ts';
import type { Marked } from '../listen/written.ts';

/** the words of a possible slip, as they are recited */
function hear({ k, from, to }: PossibleSlip) {
	void playWords(k, from, to - from + 1);
}
</script>

{#snippet marked([before, letter, after]: Marked)}<b lang="ar">{before}<mark>{letter}</mark>{after}</b>{/snippet}

{#if chooser.now}
	{const m = $derived(chooser.now)}
	<div id="chooser" role="dialog" tabindex="-1" lang={prefs.lang} dir={by('rtl', 'ltr')} aria-labelledby={m.kind === 'slip' ? 'what' : undefined} aria-label={m.kind === 'slip' ? undefined : t().vm.ayah(Number(m.k.split(':')[1]))} style={chooser.style}>
		{#if m.kind === 'ask'}
			{#each m.opts as r}
				{const right = $derived(plain(r) === plain(m.q.m.here))}
				<button
					class={['opt', { yes: m.picked && right, no: m.picked && plain(m.picked) === plain(r) && !right }]}
					lang="ar"
					dir="rtl"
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
			{const c = $derived(m.slip)}
			{const what = $derived(c.about)}
			<h2 id="what" class={['what', { sound: c.sound }]}>{t().about[what]}</h2>
			<p class="ask">
				{#if c.sound && !c.sound.heard}
					{t().noLetter} {@render marked(c.sound.was)}
				{:else if c.sound?.heard}
					{t().heardAs} {@render marked(c.sound.heard)}{t().here} {@render marked(c.sound.was)}
				{:else if c.alt}
					{t().heardAs} <b lang="ar">{noWaqf(c.alt)}</b>{t().here} <b lang="ar">{noWaqf(m.here)}</b>
				{:else if what === 'passed'}
					{t().goOnFrom} <b lang="ar">{noWaqf(m.here)}</b>
				{:else}
					{t().unheard} <b lang="ar">{noWaqf(m.here)}</b>
				{/if}
			</p>
			<button class="opt do" data-r="fine" onclick={takeBack}>{t().fine}</button>
			<button class="opt do" data-r="qari" onclick={() => hear(c)}>{t().playWords}</button>
			{#if m.rule}<button class="opt do" data-r="rule" onclick={showRule}>{t().rule}</button>{/if}
			{#if !c.sound}<button class="opt do" data-r="ping" onclick={() => play([cueOf(what)])}>{t().ping}</button>{/if}
		{/if}
	</div>
{/if}
