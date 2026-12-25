<script lang="ts">
import { t } from '../lib/i18n.ts';
import type { Selection } from '../lib/notes.svelte.ts';
import { prefs } from '../lib/prefs.svelte.ts';

let { s }: { s: Selection } = $props();
</script>

{#if prefs.lang === 'en'}
	<p class="body" lang="en" dir="ltr">{s.v.en}</p>
{:else if prefs.lang === 'id' && s.id}
	<p class="body" lang="id" dir="ltr">{s.id}</p>
{:else}
	{#if prefs.lang === 'id'}<p class="hint">{t().noTafsir}</p>{/if}
	<p class="body" lang="ar" dir="rtl">{s.v.ma}</p>
{/if}
