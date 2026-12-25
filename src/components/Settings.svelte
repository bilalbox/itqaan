<script lang="ts">
import { tick } from 'svelte';
import { els } from '../lib/dom.ts';
import { by, t, words } from '../lib/i18n.ts';
import { takes } from '../lib/listen.svelte.ts';
import { offline } from '../lib/offline.svelte.ts';
import { redraw } from '../lib/pager.ts';
import { repaint } from '../lib/paint.ts';
import { PAGES, prefs, STYLES, save } from '../lib/prefs.svelte.ts';
import { sources } from '../lib/sources.ts';
import { setStyle } from '../lib/surface.ts';
import { LEGEND } from '../lib/tajwid.ts';
import { canShade, setTheme } from '../lib/theme.ts';
import type { Lang } from '../lib/types.ts';
import { ui } from '../lib/ui.svelte.ts';
import { weak } from '../lib/weak.svelte.ts';
import { hasLab, lab, useLab } from '../listen/lab.svelte.ts';
import Icon from './Icon.svelte';

// the page, and where the notes land on it
const mini = {
	sheet:
		'<path d="M9 9h22M9 15h22M9 21h22"/><path class="n" d="M3 30a4 4 0 0 1 4-4h26a4 4 0 0 1 4 4v19H3z"/>',
	card: '<path d="M9 9h22M9 15h22M9 39h22M9 45h22"/><rect class="n" x="13" y="19" width="20" height="15" rx="3"/>',
	fold: '<path d="M9 9h22M9 15h22M9 39h22M9 45h22"/><path class="n" d="M3 20h34v14H3z"/>',
};
const themes = [
	['', 'auto'],
	['light', 'day'],
	['dark', 'night'],
] as const;
const langs: [Lang, string][] = [
	['ar', 'العربية'],
	['en', 'English'],
];
let sure = $state(false); // clearing cannot be undone, so it takes two taps

const vowelNote = $derived(
	lab.state === 'loading'
		? t().vowelsGet(Math.round(lab.part * 100))
		: lab.state === 'slow'
			? t().vowelsSlow
			: lab.state === 'failed'
				? t().vowelsFail
				: t().vowelsHint,
);
const awayNote = $derived(
	offline.saved === PAGES
		? t().awayAll
		: offline.state === 'getting'
			? t().awayPart(offline.saved)
			: offline.state === 'full'
				? t().awayFull
				: offline.state === 'failed'
					? t().awayFail
					: t().awayHint(prefs.tajwid ? 175 : 125),
);

async function speak(lang: Lang) {
	prefs.lang = lang;
	save();
	await tick();
	els.settings.querySelector<HTMLInputElement>(`[name=lang][value=${lang}]`)?.focus();
}
function colour(on: boolean) {
	prefs.tajwid = on;
	save();
	redraw();
	void offline.count();
}
function mark(on: boolean) {
	prefs.marks = on;
	save();
	void repaint();
}
function check(on: boolean) {
	prefs.vowels = on;
	save();
	if (on) void useLab();
	takes();
}
function clear() {
	if (!sure) {
		sure = true;
		return;
	}
	weak.clear();
	void repaint();
}
/** Safari does not know closedby yet */
function outside(dialog: HTMLDialogElement) {
	if ('closedBy' in HTMLDialogElement.prototype) return;
	const f = (e: MouseEvent) => {
		if (e.target !== dialog) return;
		const r = dialog.getBoundingClientRect();
		if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
			dialog.close();
	};
	dialog.addEventListener('click', f);
	return () => dialog.removeEventListener('click', f);
}
</script>

{#snippet toggle(name: string, on: boolean, set: (on: boolean) => void)}
	<input type="checkbox" role="switch" {name} checked={on} aria-checked={on} onchange={(e) => set(e.currentTarget.checked)} />
{/snippet}

<dialog
	id="settings"
	closedby="any"
	aria-labelledby="settings-title"
	lang={prefs.lang}
	dir={by('rtl', 'ltr')}
	bind:this={els.settings}
	onclose={() => {
		sure = false;
	}}
	{@attach outside}
>
	<form method="dialog">
		<header>
			<!-- svelte-ignore a11y_autofocus -->
			<h1 id="settings-title" tabindex="-1" autofocus>{t().settings}</h1>
			<button aria-label={t().close}><Icon name="close" /></button>
		</header>
		<div class="row" role="radiogroup" aria-labelledby="lang-label">
			<span id="lang-label">{t().lang}</span>
			<div class="seg">
				{#each langs as [lang, name]}
					<label><input type="radio" name="lang" value={lang} checked={prefs.lang === lang} onchange={() => speak(lang)} /><span {lang}>{name}</span></label>
				{/each}
			</div>
		</div>
		<div class="row" role="radiogroup" aria-labelledby="theme-label">
			<span id="theme-label">{t().theme}</span>
			<div class="seg">
				{#each themes as [value, name]}
					<label><input type="radio" name="theme" {value} checked={prefs.theme === value} onchange={() => setTheme(value)} /><span>{t()[name]}</span></label>
				{/each}
			</div>
		</div>
		<fieldset aria-describedby="notes-hint">
			<legend>{t().notes}</legend>
			<p class="hint" id="notes-hint">{t().notesHint}</p>
			<div class="kinds">
				{#each STYLES as style}
					<label
						><input type="radio" name="notes" value={style} checked={prefs.notes === style} onchange={() => setStyle(style)} />
						<svg viewBox="0 0 40 52" aria-hidden="true"><rect x="1.5" y="1.5" width="37" height="49" rx="4" />{@html mini[style]}</svg><span>{t()[style]}</span></label
					>
				{/each}
			</div>
		</fieldset>
		<label class="row"
			><span
				>{t().tajwid}{#if ui.mode === 'test'}<small class="hint">{t().tajwidOff}</small>{:else if !canShade}<small class="hint">{t().noNight}</small>{/if}</span
			>{@render toggle('tajwid', prefs.tajwid, colour)}</label
		>
		<ul class="legend">
			{#each LEGEND as [, day, dark, ar, en]}<li><i style:background={`light-dark(${day},${dark})`}></i>{by(ar, en)}</li>{/each}
			<li class="box"><i></i>{t().waqf}</li>
		</ul>
		<label class="row"><span>{t().weakT}<small class="hint">{t().weakHint}</small></span>{@render toggle('marks', prefs.marks, mark)}</label>
		<p class="count">
			<span>{weak.count ? words(weak.count) : t().none}</span>
			{#if weak.count}<button type="button" data-clear onclick={clear}>{sure ? t().sure : t().clear}</button>{/if}
		</p>
		{#if hasLab}
			<label class="row"
				><span>{t().vowels}<small class="hint" id="vowels-note" role="status">{vowelNote}</small></span>{@render toggle('vowels', prefs.vowels, check)}</label
			>
			<!-- the reader's own switch over sharing recordings with Quran Lab -->
			{#if lab.client?.sharing.isAvailable}<quranlab-sharing-settings client={lab.client}></quranlab-sharing-settings>{/if}
		{/if}
		{#if offline.able}
			<div class="row" id="away">
				<span>{t().away}<small class="hint" role="status">{awayNote}</small></span>
				{#if offline.state === 'getting'}
					<button type="button" class="act" onclick={() => offline.stop()}>{t().awayStop}</button>
				{:else if offline.saved < PAGES}
					<button type="button" class="act" onclick={() => offline.download()}>{t().awayGet}</button>
				{/if}
			</div>
		{/if}
		<section class="sources">
			<h2>{t().sources}</h2>
			<dl>{#each sources() as [what, from]}<div><dt>{what}</dt><dd>{@html from}</dd></div>{/each}</dl>
		</section>
		<footer class="about">
			<p>{t().helper}</p>
			<p><a href={`${import.meta.env.BASE_URL}privacy/`}>{t().privacy}</a></p>
		</footer>
	</form>
</dialog>
