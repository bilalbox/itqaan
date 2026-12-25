<script lang="ts">
import { ref, t } from '../lib/i18n.ts';
import { jump } from '../lib/turn.ts';
import type { Place } from '../lib/types.ts';
import Icon from './Icon.svelte';

let { r, here = false }: { r: Place; here?: boolean } = $props();
const mix = $derived(r.mid.some((x) => x[1]) && r.mid.some((x) => !x[1]));
</script>

{#snippet line()}
	<span class="ref"><span>{ref(r)}</span>{#if !here}<Icon name="next" />{/if}</span>
	<span class="ln" lang="ar" dir="rtl"
		><span class="pre"><span>{r.pre.join(' ')}</span></span><span class={['mid', { mix }]}
			>{#each r.mid as [word, own], i}{i ? ' ' : ''}<span class={{ x: own }}>{word}</span>{:else}<i class="gap" title={t().nothing}></i>{/each}</span
		><span class="post">{r.post.join(' ')}</span></span
	>
{/snippet}

{#if here}
	<div class="cr here">{@render line()}</div>
{:else}
	<button class="cr there" onclick={() => jump(r)}>{@render line()}</button>
{/if}
