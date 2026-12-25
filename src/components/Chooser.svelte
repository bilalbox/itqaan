<script lang="ts">
import { ref, t } from '../lib/i18n.ts';
import { noWaqf, plain } from '../lib/lookalikes.ts';
import { chooser } from '../lib/menu.svelte.ts';
import { answer, hideFrom, revealTo, showRule, takeBack } from '../lib/review.ts';
</script>

{#if chooser.now}
	{const m = $derived(chooser.now)}
	<div id="chooser" role="dialog" style={chooser.style}>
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
		{:else}
			{const c = $derived(m.check)}
			<p class="ask">
				{#if c.sound?.heard}
					{t().heardAs} <b lang="ar">{c.sound.heard}</b>{t().here} <b lang="ar">{c.sound.was}</b>
				{:else if c.sound}
					{t().noLetter} <b lang="ar">{c.sound.was}</b>
				{:else if c.alt}
					{t().heardAs} <b lang="ar">{noWaqf(c.alt)}</b>
				{:else}
					{t().unheard}
				{/if}
			</p>
			<button class="opt do" data-r="fine" onclick={takeBack}>{t().fine}</button>
			{#if c.alt}<button class="opt do" data-r="rule" onclick={showRule}>{t().rule}</button>{/if}
		{/if}
	</div>
{/if}
