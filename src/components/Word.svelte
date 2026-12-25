<script lang="ts">
import { missedTimes, t } from '../lib/i18n.ts';
import type { Selection } from '../lib/notes.svelte.ts';
import { repaint } from '../lib/paint.ts';
import { prefs } from '../lib/prefs.svelte.ts';
import { refit } from '../lib/surface.ts';
import { weak } from '../lib/weak.svelte.ts';
import More from './More.svelte';

let { s, brief = false }: { s: Selection; brief?: boolean } = $props();
const id = $derived(`${s.k}/${s.wi}`);
const mark = $derived(prefs.marks ? weak.marks[id] : undefined);
const root = $derived(s.w.ra ? [...s.w.ra.replace(/ا/g, 'أ')].join(' ') : '');
const entry = $derived(s.w.r ? s.d.raghib[s.w.r] : undefined);
const clip = (x: string) => (x.length > 620 ? `${x.slice(0, x.lastIndexOf(' ', 620))} …` : x);

function unmark() {
	weak.set(id, undefined);
	weak.keep();
	void repaint();
	refit();
}
</script>

<p class="gloss" lang="ar" dir="rtl"><span class="word">{s.w.t}</span>&ensp;{(s.w.m ?? '').replace(/["\u200c]{2,}/g, '"')}</p>
{#if prefs.lang === 'en'}<p class="gloss en-gloss" lang="en" dir="ltr">{s.w.e ?? ''}</p>{/if}
{#if root}<p class="meta"><span>{t().root}<b lang="ar">{root}</b></span></p>{/if}
{#if mark}
	<p class="meta missed"><span>{missedTimes(mark[1])}</span><button data-unmark onclick={unmark}>{t().unmark}</button></p>
{/if}
{#if entry}
	<More label={t().raghib}>
		{#each entry as x}<p class="body" lang="ar" dir="rtl">{clip(x)}</p>{/each}
	</More>
{/if}
{#if !brief}<p class="src">{t().srcW}</p>{/if}
