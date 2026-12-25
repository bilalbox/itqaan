<script lang="ts">
import type { Selection } from '../lib/notes.svelte.ts';
import { prefs } from '../lib/prefs.svelte.ts';

let { s }: { s: Selection } = $props();
</script>

{#if prefs.lang === 'en'}
	<p class="body" lang="en" dir="ltr">{s.v.en}</p>
{:else}
	<p class="body" lang="ar" dir="rtl">{s.v.ma}</p>
{/if}
