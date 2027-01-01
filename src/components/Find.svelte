<script lang="ts">
import { tick, untrack } from 'svelte';
import { mushafIndex, mushafText, pageOfAyah } from '../lib/data.ts';
import { $ as at, els } from '../lib/dom.ts';
import { planLine } from '../lib/due.ts';
import { type Found, pageOf, places, search, type Text } from '../lib/find.ts';
import { openMushaf } from '../lib/home.ts';
import { by, num, refOf, suraName, t } from '../lib/i18n.ts';
import { planning } from '../lib/planning.svelte.ts';
import { prefs } from '../lib/prefs.svelte.ts';
import { openToday } from '../lib/review.ts';
import { visit } from '../lib/turn.ts';
import { ui } from '../lib/ui.svelte.ts';
import { whereOn } from '../lib/whereabouts.ts';
import Gear from './Gear.svelte';
import Icon from './Icon.svelte';
import PartList from './PartList.svelte';

let { settings }: { settings: () => void } = $props();

const MOST = 60; // more than this and it is quicker to type another word
const index = mushafIndex();
/** the suras, with each juzʾ where it begins */
const contents: Found[] = [
	...index.surahs.map((_, i): Found => ({ kind: 'sura', s: i + 1, p: pageOf(index, i + 1, 1) })),
	...index.juz.map((k, i): Found => ({ kind: 'juz', n: i + 1, p: pageOf(index, ...k), k: k.join(':') })),
].sort((a, b) => order(a) - order(b));
function order(x: Found) {
	if (x.kind === 'sura') return x.s * 1000 + 1;
	const [s, a] = index.juz[x.kind === 'juz' ? x.n - 1 : 0];
	return s * 1000 + a - 0.5; // a juzʾ that begins with a sura stands before it
}

/** what the list is of while nothing is typed */
let view = $state<'suras' | 'parts'>('suras');
let typed = $state('');
let text = $state.raw<Text | null>(null);
let failed = $state(false);
let list: HTMLElement;

const wordy = $derived(!/\d|[٠-٩]/.test(typed) && (typed.match(/[ء-ي]/g)?.length ?? 0) > 2);
const named = $derived(places(index, typed));
const inText = $derived(wordy && text ? search(index, text, typed) : []);
const found = $derived(typed.trim() ? [...named, ...inText.slice(0, MOST)] : contents);
/** the sura being read, to open the list at */
const here = $derived(contents.find((x) => x.kind === 'sura' && x.s === index.pages[prefs.page - 1].s));

$effect(() => {
	if (!ui.finding) return;
	void untrack(show);
});
async function show() {
	const { wanted } = ui;
	ui.wanted = null;
	typed = '';
	if (wanted === 'suras') view = 'suras';
	await tick();
	settle();
	// a keyboard that comes up by itself would cover half the list; where there are real keys, typing can start at once
	if (wanted ? wanted === 'typing' : matchMedia('(hover: hover)').matches) at('input', els.find)?.focus();
	else list.focus({ preventScroll: true });
}
/** to the sura or ḥizb being read */
function settle() {
	const row = at('[aria-current]', list);
	list.scrollTop = row ? row.offsetTop - list.offsetTop - 110 : 0;
}
async function look(at: typeof view) {
	view = at;
	await tick();
	settle();
}
async function load() {
	list.scrollTop = 0;
	if (text) return;
	failed = false;
	try {
		text = await mushafText();
	} catch {
		failed = true;
	}
}
function go(x: Found | undefined) {
	if (!x) return;
	openMushaf();
	if (x.kind === 'words') visit(x.p, x.k, x.i, x.n);
	else visit(x.p, 'k' in x ? x.k : undefined);
}
function toPart(k: string) {
	openMushaf();
	visit(pageOfAyah(k), k);
}
const reading = $derived(whereOn(prefs.page));
/** the part of the screen the keyboard leaves free */
function fit(home: HTMLElement) {
	const v = window.visualViewport;
	if (!v) return;
	const f = () => home.style.setProperty('--vh', `${v.height}px`);
	f();
	v.addEventListener('resize', f);
	return () => v.removeEventListener('resize', f);
}
</script>

<section
	id="find"
	hidden={!ui.finding}
	inert={!!planning.screen || planning.asking}
	aria-label={t().find}
	lang={prefs.lang}
	dir={by('rtl', 'ltr')}
	bind:this={els.find}
	{@attach fit}
>
	<form
		role="search"
		onsubmit={(e) => {
			e.preventDefault();
			if (typed.trim()) go(found[0]);
		}}
	>
		<Icon name="find" />
		<input
			type="search"
			dir="auto"
			enterkeyhint="go"
			autocomplete="off"
			autocorrect="off"
			spellcheck="false"
			placeholder={t().findWhat}
			aria-label={t().findWhat}
			bind:value={typed}
			oninput={load}
		/>
		<Gear {settings} />
	</form>
	<!-- where the reader left off -->
	<button class="resume" onclick={openMushaf}>
		<span>{t().book}</span><small>{suraName(index.pages[prefs.page - 1].s)} · {t().page(prefs.page)}</small><Icon name="next" />
	</button>
	<button class={['today', { over: planning.plan && !planning.pages.length && !planning.waiting.length }]} onclick={openToday}>
		<span
			>{planLine()}</span
		><Icon name="next" />
	</button>
	{#if !typed.trim()}
		<div class="views" role="group" aria-label={t().find}>
			<button type="button" data-v="suras" aria-pressed={view === 'suras'} onclick={() => look('suras')}>{t().suras}</button>
			<button type="button" data-v="parts" aria-pressed={view === 'parts'} onclick={() => look('parts')}>{t().parts}</button>
		</div>
	{/if}
	<div class="list" tabindex="-1" bind:this={list}>
		{#if ui.finding && view === 'parts' && !typed.trim()}
			<PartList at={reading} pick={toPart} />
		{:else if ui.finding}
			{#each found as x}
				<button class={['go', { part: x.kind === 'juz' }]} aria-current={x === here ? 'true' : undefined} onclick={() => go(x)}>
					{#if x.kind === 'sura'}
						<small>{num(x.s)}</small><span>{suraName(x.s)}</span>
					{:else if x.kind === 'juz'}
						<small></small><span>{t().juz(x.n)}</span>
					{:else if x.kind === 'hizb'}
						<small></small><span>{t().hizb(x.n)}</span>
					{:else if x.kind === 'page'}
						<small></small><span>{t().page(x.p)}</span>
					{:else}
						<small></small><span>{refOf(x.k)}</span>
					{/if}
					<small>{x.kind === 'page' ? suraName(index.pages[x.p - 1].s) : t().page(x.p)}</small>
					{#if x.kind === 'words' && text}
						{const ws = $derived(text.words.get(x.k)!)}
						<span class="bit" lang="ar" dir="rtl"
							>{ws.slice(Math.max(0, x.i - 2), x.i).join(' ')} <b>{ws.slice(x.i, x.i + x.n).join(' ')}</b>
							{ws.slice(x.i + x.n, x.i + x.n + 9).join(' ')}</span
						>
					{/if}
				</button>
			{/each}
			{#if typed.trim()}
				<p role="status">
					{#if inText.length > MOST}{t().firstOf(MOST, inText.length)}{:else if wordy && failed}{t().noText}{:else if !found.length && (text || !wordy)}{t().noFind}{/if}
				</p>
			{/if}
		{/if}
	</div>
</section>
