<script lang="ts">
import { tick } from 'svelte';
import { appUpdate } from '../lib/app-update.svelte.ts';
import { CUES, play } from '../lib/cues.ts';
import { els, outside } from '../lib/dom.ts';
import { planLine } from '../lib/due.ts';
import { by, t, words } from '../lib/i18n.ts';
import { mushaf, offline, recitations } from '../lib/offline.svelte.ts';
import { redraw } from '../lib/pager.ts';
import { repaint } from '../lib/paint.ts';
import { planning } from '../lib/planning.svelte.ts';
import { APP, appOffer, appVersion, updatesItself } from '../lib/pocket.ts';
import { type Cues, PAGES, prefs, save } from '../lib/prefs.svelte.ts';
import { prime, stop } from '../lib/qari.svelte.ts';
import { QARIS, type Qari } from '../lib/qaris.ts';
import { openToday } from '../lib/review.ts';
import { sources } from '../lib/sources.ts';
import { LEGEND } from '../lib/tajwid.ts';
import { canShade, setTheme } from '../lib/theme.ts';
import type { Lang } from '../lib/types.ts';
import { ui } from '../lib/ui.svelte.ts';
import { update } from '../lib/update.svelte.ts';
import { copyDetails, versions } from '../lib/versions.ts';
import { voice } from '../lib/voice.svelte.ts';
import { regain } from '../lib/walk.ts';
import { weak } from '../lib/weak.svelte.ts';
import { canListen, lab } from '../listen/model.svelte.ts';
import { DEFAULT_FEEDBACK_EMAIL, feedbackHref } from '../pwakit/feedback.ts';
import Icon from './Icon.svelte';

const themes = [
	['', 'auto'],
	['light', 'day'],
	['dark', 'night'],
] as const;
const langs: [Lang, string][] = [
	['ar', 'العربية'],
	['en', 'English'],
	['id', 'Indonesia'],
];
const app = appOffer();
const byHand = $derived(!updatesItself() || appUpdate.state === 'failed'); // how a newer Android app is had
let copied = $state<boolean | null>(null);
const fb = $derived(
	feedbackHref(
		{
			app: 'itqaan',
			appName: 'Itqaan',
			version: versions().join(' · '),
			screen: typeof window !== 'undefined' ? window.location.hash || '#/' : '#/',
			lang: prefs.lang,
		},
		{
			online: typeof navigator === 'undefined' ? true : navigator.onLine,
			words: { keep: t().feedbackKeep, write: t().feedbackWrite },
		},
	),
);
let planSure = $state(false); // so does clearing the plan
let replacing = $state(false); // and so does taking another in its place
let planNote = $state('');
let sure = $state(false); // clearing cannot be undone, so it takes two taps

const awayNote = $derived(noteOf(mushaf, t().awayAll, t().awayHint(prefs.tajwid ? 175 : 125)));
const recitation = $derived(recitations[prefs.qari]);
const recitedNote = $derived(
	noteOf(recitation, t().keptAll, t().keptHint(QARIS.find((x) => x.id === prefs.qari)!.mb)),
);
let removing = $state(false);
let credits = $state(false); // the sources are unfolded
function noteOf(x: typeof mushaf, all: string, hint: string) {
	if (x.saved === PAGES) return all;
	if (x.state === 'getting') return t().awayPart(x.saved);
	return x.state === 'full' ? t().awayFull : x.state === 'failed' ? t().awayFail : hint;
}
function choose(qari: Qari) {
	stop();
	removing = false;
	prefs.qari = qari;
	save();
	void recitation.count();
}
async function remove() {
	if (!removing) {
		removing = true;
		return;
	}
	removing = false;
	stop();
	await recitation.remove();
}

function toPlan() {
	els.settings.close();
	openToday();
}
function savePlan() {
	const a = document.createElement('a');
	a.href = URL.createObjectURL(new Blob([planning.file()], { type: 'application/json' }));
	a.download = `itqaan-plan-${new Date().toLocaleDateString('en-CA')}.json`;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
async function openPlanFile(e: Event & { currentTarget: HTMLInputElement }) {
	const input = e.currentTarget;
	const file = input.files?.[0];
	if (!file) return;
	planNote = planning.take(await file.text()) ? t().plan.taken : t().plan.badFile;
	input.value = '';
	replacing = false;
}
function clearPlan() {
	if (planSure) planning.clear();
	planSure = !planSure;
}

async function speak(lang: Lang) {
	prefs.lang = lang;
	save();
	void mushaf.count();
	await tick();
	els.settings.querySelector<HTMLInputElement>(`[name=lang][value=${lang}]`)?.focus();
}
function colour(on: boolean) {
	prefs.tajwid = on;
	save();
	redraw();
	void mushaf.count();
}
function mark(on: boolean) {
	prefs.marks = on;
	save();
	void repaint();
}
function sounds(value: Cues) {
	prefs.cues = value;
	if (value === 'reciter') prime();
	save();
}
function repeats(on: boolean) {
	prefs.repeat = on;
	save();
}
/** those the reader may hear, as they have chosen */
const cues = $derived(CUES.filter((x) => (x === 'again' ? prefs.repeat : prefs.cues !== 'silent')));
function clear() {
	if (!sure) {
		sure = true;
		return;
	}
	weak.clear();
	void repaint();
}
</script>

{#snippet toggle(name: string, on: boolean, set: (on: boolean) => void)}
	<input type="checkbox" role="switch" {name} checked={on} aria-checked={on} onchange={(e) => set(e.currentTarget.checked)} />
{/snippet}

{#snippet get(x: typeof mushaf)}
	{#if x.state === 'getting'}
		<button type="button" class="act" onclick={() => x.stop()}>{t().awayStop}</button>
	{:else if x.saved < PAGES}
		<button type="button" class="act" onclick={() => x.download()}>{t().awayGet}</button>
	{/if}
{/snippet}

<dialog
	id="settings"
	closedby="any"
	aria-labelledby="settings-title"
	lang={prefs.lang}
	dir={by('rtl', 'ltr')}
	bind:this={els.settings}
	onclose={() => {
		regain(els.settings);
		credits = false;
		sure = false;
		planSure = false;
		planNote = '';
		replacing = false;
		removing = false;
	}}
	{@attach outside}
>
	<form method="dialog">
		<header>
			<!-- svelte-ignore a11y_autofocus -->
			<h1 id="settings-title" tabindex="-1" autofocus>{t().settings}</h1>
			<button aria-label={t().close}><Icon name="close" /></button>
		</header>
		<div role="status">
			{#if update.ready}
				<div id="update" class="newer">
					<span>{t().newer}<small>{t().newerHint}</small></span>
					<button type="button" disabled={update.applying} onclick={() => update.apply()}>{update.applying ? t().updating : t().update}</button>
				</div>
			{/if}
			{#if appUpdate.due}
				<div id="app-update" class="newer">
					<span>{t().appNewer}<small>{appUpdate.state === 'failed' ? t().appFailed : byHand ? t().appNewerHint : t().appSelfHint}</small></span>
					{#if byHand}<a href={APP}>{t().appGet}</a>
					{:else}<button type="button" disabled={appUpdate.state === 'getting'} onclick={appUpdate.apply}>{appUpdate.state === 'getting' ? t().updating : t().update}</button>{/if}
				</div>
			{/if}
		</div>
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
		<label class="row"
			><span
				>{t().tajwid}{#if ui.mode === 'test'}<small class="hint">{t().tajwidOff}</small>{:else if !canShade}<small class="hint">{t().noNight}</small>{/if}</span
			>{@render toggle('tajwid', prefs.tajwid, colour)}</label
		>
		<ul class="legend">
			{#each LEGEND as [, day, dark, ar, en, id]}<li><i style:background={`light-dark(${day},${dark})`}></i>{by(ar, en, id)}</li>{/each}
			<li class="box"><i></i>{t().waqf}</li>
		</ul>
		<label class="row"><span>{t().weakT}<small class="hint">{t().weakHint}</small></span>{@render toggle('marks', prefs.marks, mark)}</label>
		<p class="count">
			<span>{weak.count ? words(weak.count) : t().none}</span>
			{#if weak.count}<button type="button" data-clear onclick={clear}>{sure ? t().sure : t().clear}</button>{/if}
		</p>
		<!-- not while a sitting of Voice mode waits for the reader to come back from the page -->
		{#if !voice.open}
			<button type="button" class="row" id="plan-open" onclick={toPlan}>
				<span>{#if planning.plan}{t().plan.file}<small>{planLine()}</small>{:else}{planLine()}{/if}</span><Icon name="next" />
			</button>
		{/if}
		<!-- the Android app can neither save a file nor open one -->
		{#if planning.plan || appVersion() === null}
			<div class="row tall" id="plan-file">
				<small class="hint" role="status">{planNote || (appVersion() === null ? t().plan.fileHint : '')}</small>
				<span class="acts">
					{#if appVersion() === null}
						{#if planning.plan}<button type="button" class="act" onclick={savePlan}>{t().plan.saveFile}</button>{/if}
						{#if planning.plan && !replacing}<button type="button" class="act" onclick={() => (replacing = true)}>{t().plan.openFile}</button>
						{:else}<label class="act"><input type="file" accept=".json,application/json" onchange={openPlanFile} />{planning.plan ? t().plan.replaces : t().plan.openFile}</label>{/if}
					{/if}
					{#if planning.plan}<button type="button" class="act" onclick={clearPlan}>{planSure ? t().sure : t().plan.clear}</button>{/if}
				</span>
			</div>
		{/if}
		<div class="row tall" role="radiogroup" aria-labelledby="qari-label">
			<span id="qari-label">{t().qari}</span>
			<div class="seg pairs">
				{#each QARIS as { id }}
					<label><input type="radio" name="qari" value={id} checked={prefs.qari === id} onchange={() => choose(id)} /><span>{t().short[id]}</span></label>
				{/each}
			</div>
		</div>
		{#if canListen}
			<label class="row"><span>{t().repeat}<small class="hint">{t().repeatHint}</small></span>{@render toggle('repeat', prefs.repeat, repeats)}</label>
			<div class="row tall" role="radiogroup" aria-labelledby="cues-label" aria-describedby="cues-hint">
				<span><span id="cues-label">{t().cues}</span><small class="hint" id="cues-hint">{t().cuesHint}</small></span>
				<div class="seg">
					{#each ['silent', 'pings', 'reciter'] as const as value}
						<label><input type="radio" name="cues" {value} checked={prefs.cues === value} onchange={() => sounds(value)} /><span>{t()[value]}</span></label>
					{/each}
				</div>
			</div>
			{#if cues.length}
				<div id="cues">{#each cues as cue}<button type="button" data-cue={cue} onclick={() => play([cue])}>{t().cue[cue]}</button>{/each}</div>
			{/if}
		{/if}
		<!-- the reader's own switch over sharing recordings with Quran Lab -->
		{#if lab.client?.sharing.isAvailable}
			<!-- it reads its language only when it is made, and without one takes the browser's -->
			{#key prefs.lang}<quranlab-sharing-settings lang={prefs.lang} client={lab.client}></quranlab-sharing-settings>{/key}
		{/if}
		{#if offline.able}
			<div class="row" id="away">
				<span>{t().away}<small class="hint" role="status">{awayNote}</small></span>
				{@render get(mushaf)}
			</div>
			<div class="row" id="recited">
				<span>{t().kept}<small class="hint" role="status">{recitedNote}</small></span>
				<span class="acts">
					{@render get(recitation)}
					{#if recitation.any && recitation.state !== 'getting'}<button type="button" class="act" onclick={remove}>{removing ? t().removeSure : t().remove}</button>{/if}
				</span>
			</div>
		{/if}
		{#if canListen && app === 'get'}
			<div class="row" id="app-offer">
				<span>{t().app}<small class="hint">{t().appHint}</small></span>
				<a class="act" href={APP}>{t().appGet}</a>
			</div>
		{/if}
		<details class="sources" bind:open={credits}>
			<summary>{t().sources}<Icon name="next" /></summary>
			<dl>{#each sources() as [what, from]}<div><dt>{what}</dt><dd>{@html from}</dd></div>{/each}</dl>
		</details>
		<footer class="about">
			<p>{t().helper}</p>
			<p>
				<a
					href={fb.href}
					target={fb.external ? '_blank' : undefined}
					rel={fb.external ? 'noopener noreferrer' : undefined}
					title={fb.external ? undefined : DEFAULT_FEEDBACK_EMAIL}>{t().feedback}</a
				>
			</p>
			<p><a href={`${import.meta.env.BASE_URL}privacy/`}>{t().privacy}</a></p>
			<p id="version"><bdi dir="ltr">{versions().join(' · ')}</bdi> <button type="button" class="act" onclick={async () => (copied = await copyDetails())}>{copied === null ? t().copy : copied ? t().copied : t().copyFail}</button></p>
		</footer>
	</form>
</dialog>
