<script lang="ts">
import { tick, untrack } from 'svelte';
import Bar from './components/Bar.svelte';
import Chooser from './components/Chooser.svelte';
import Ending from './components/Ending.svelte';
import Find from './components/Find.svelte';
import Gear from './components/Gear.svelte';
import Icon from './components/Icon.svelte';
import Notes from './components/Notes.svelte';
import Parts from './components/Parts.svelte';
import Plan from './components/Plan.svelte';
import Settings from './components/Settings.svelte';
import Voice from './components/Voice.svelte';
import { els, $ as find } from './lib/dom.ts';
import { arrive, closePlan, goHome, openMushaf } from './lib/home.ts';
import { by, num, refOf, t } from './lib/i18n.ts';
import { keepLit, quiet } from './lib/listen.svelte.ts';
import { chooser, dismiss } from './lib/menu.svelte.ts';
import { notes } from './lib/notes.svelte.ts';
import { mushaf as kept, recitations } from './lib/offline.svelte.ts';
import { buildPager, fill, goPage, onPages, pageEl } from './lib/pager.ts';
import { repaint } from './lib/paint.ts';
import { planning } from './lib/planning.svelte.ts';
import { inPocket } from './lib/pocket.ts';
import { onChosen, prefs } from './lib/prefs.svelte.ts';
import { act, handlePresses } from './lib/press.ts';
import { player, stop } from './lib/qari.svelte.ts';
import { reciting } from './lib/reciting.ts';
import { done, hideAll, revealAll, setMode, step } from './lib/review.ts';
import { getting } from './lib/surahs.svelte.ts';
import { close } from './lib/surface.ts';
import { applyTheme, onNight } from './lib/theme.ts';
import { goBack, onScroll, turn } from './lib/turn.ts';
import { ui } from './lib/ui.svelte.ts';
import { update } from './lib/update.svelte.ts';
import { refresh } from './lib/view.ts';
import { voice } from './lib/voice.svelte.ts';
import { regain, walks } from './lib/walk.ts';
import { whereHTML } from './lib/whereabouts.ts';
import { connect } from './listen/model.svelte.ts';

/** Runs once. Untracked, or every setting read in here would build the mushaf again when it changes. */
const mushaf = (main: HTMLElement) => untrack(() => begin(main));
function begin(main: HTMLElement) {
	els.mushaf = main;
	buildPager(whereHTML);
	applyTheme();
	onNight(applyTheme);
	onChosen((what) => {
		if (what.includes('theme') || what.includes('tajwid')) applyTheme();
		else if (what.includes('marks') || what.includes('lang')) void repaint();
	});
	onPages(() => {
		if (ui.mode === 'review') refresh();
	});
	goPage(prefs.page);
	if (!prefs.held)
		void fill(prefs.page).then(() => {
			const hint = document.createElement('span');
			hint.id = 'hint';
			hint.textContent = t().hint;
			find('.foot', pageEl(prefs.page))?.append(hint);
		});
	main.addEventListener('scroll', onScroll, { passive: true });
	// a page that is scrolled takes the word from under its menu
	const scrolled = (e: Event) => e.target !== main && dismiss();
	main.addEventListener('scroll', scrolled, { capture: true, passive: true });
	const off = handlePresses(main);
	const still = walks(main, act);
	const leave = arrive();
	return () => {
		leave();
		main.removeEventListener('scroll', onScroll);
		main.removeEventListener('scroll', scrolled, { capture: true });
		off();
		still();
	};
}
function settings() {
	close();
	ui.strip = false;
	els.settings.showModal();
	planning.look();
	void kept.count();
	void recitations[prefs.qari].count();
	if (prefs.listened) connect().catch(() => {}); // for the choice about sharing recordings
	els.settings.scrollTop = 0;
}
const covered = $derived(ui.finding || voice.covering || planning.asking || !!planning.screen);
$effect(() => {
	if (!covered) void tick().then(() => regain());
});
/** By keyboard, or with a screen reader: the strip, with the focus in it. */
async function menu() {
	ui.strip = !ui.strip;
	await tick();
	find('#strip button')?.focus();
}
/** what had the focus goes with the strip */
const strip = () => () => void tick().then(() => regain());
function onkeydown(e: KeyboardEvent) {
	if (els.settings.open || ui.parts || voice.covering) return;
	if (planning.asking || planning.screen) {
		if (e.key !== 'Escape') return;
		if (planning.asking) planning.later();
		else closePlan();
		return;
	}
	if (ui.finding) {
		if (e.key === 'Escape') openMushaf();
		return;
	}
	const onButton = (e.target as Element).closest?.('button, summary, a, #surface *, #chooser *');
	const inside = (e.target as Element).closest?.('#surface *, #chooser *'); // where arrows are not for the page
	if (ui.mode === 'review' && !onButton && [' ', '+', '=', '-', '_'].includes(e.key)) {
		e.preventDefault();
		if (e.key === '_') hideAll();
		else if (e.key === ' ' && e.shiftKey) revealAll();
		else step(e.key === '-' ? -1 : 1);
	} else if (e.key === 'Escape') {
		if (chooser.now) dismiss();
		else if (notes.sel) close();
		else if (player.k || player.prompting) stop();
		else ui.strip = false;
	} else if (!inside && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
		e.preventDefault();
		turn(e.key === 'ArrowLeft' ? 1 : -1);
	}
}
let resized: ReturnType<typeof setTimeout>;
function onresize() {
	close();
	clearTimeout(resized);
	resized = setTimeout(() => goPage(prefs.page), 80);
}
</script>

<svelte:window {onkeydown} {onresize} />
<svelte:document
	onvisibilitychange={() => {
		if (!document.hidden) {
			reciting.seen();
			keepLit();
			update.look();
			voice.onSeen();
			planning.look();
			return;
		}
		reciting.hidden();
		if (!inPocket()) {
			quiet(); // a browser is not to listen from the background, and would hear nothing
			voice.onHidden();
		}
	}}
/>

<Settings />
<Find {settings} />
<Plan />
<Voice />
{#if planning.asking}<Ending />{/if}
{#if ui.parts}<Parts />{/if}
<!-- while the reader is at home or in Voice mode nothing under it can be reached -->
<div id="book" inert={covered}>
	<main id="mushaf" class={{ stripped: ui.strip, reviewing: ui.mode === 'review' }} aria-label={t().book} {@attach mushaf}></main>
	<button class="turn next" lang={prefs.lang} aria-label={t().next} onclick={() => turn(1)}><Icon name="next" /></button>
	<button class="turn prev" lang={prefs.lang} aria-label={t().prev} onclick={() => turn(-1)}><Icon name="prev" /></button>
	<Notes />
	<Chooser />
	<button id="menu" lang={prefs.lang} aria-expanded={ui.strip} onclick={menu}>{t().menu}</button>
	{#if ui.strip}
		<div id="strip" lang={prefs.lang} dir={by('rtl', 'ltr')} {@attach strip}>
			<span>
			<button data-a="review" aria-pressed={ui.mode === 'review'} onclick={() => void (ui.mode === 'review' ? done() : setMode('review'))}>{t().review}</button>
			<button data-a="test" aria-pressed={ui.mode === 'test'} onclick={() => setMode(ui.mode === 'test' ? 'read' : 'test')}>{t().test}</button>
			<button data-a="voice" onclick={() => voice.enter()}>{t().voice}</button>
			</span>
			<span>
			<button data-a="find" aria-label={t().find} onclick={() => goHome('typing')}><Icon name="find" /></button>
			<Gear data-a="settings" {settings} />
			</span>
		</div>
	{/if}
	<Bar />
	{#if (player.k || player.prompting) && !ui.strip}
		<button id="playing" lang={prefs.lang} dir={by('rtl', 'ltr')} aria-label={t().stopQari} onclick={stop}><Icon name="stop" />{t().qaris[prefs.qari]}{getting.part === null ? '' : ` ${num(getting.part)}%`}</button>
	{:else if voice.inspecting && !ui.strip}
		<button id="voice-done" lang={prefs.lang} dir={by('rtl', 'ltr')} onclick={() => voice.doneInspecting()}>{t().done}</button>
	{:else if ui.trail && !ui.strip}
		<button id="back" lang={prefs.lang} dir={by('rtl', 'ltr')} onclick={goBack}><Icon name="prev" />{refOf(ui.trail.k)}</button>
	{/if}
</div>
<div id="tip" role="status" lang={prefs.lang} dir={by('rtl', 'ltr')} hidden={!ui.tip}>{ui.tip}</div>
<div class="aloud" role="status" lang="ar">{ui.peeked}</div>
