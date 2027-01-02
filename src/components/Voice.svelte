<!-- Voice mode: status-first full-screen sitting without the page. Colour says who is heard, one large number can be read at
     arm's length, and tapping the screen pauses and resumes. -->
<script lang="ts">
import { pageOfAyah } from '../lib/data.ts';
import { ayatN, by, num, pagesN, questionsN, refOf, suraName, t } from '../lib/i18n.ts';
import { LENS, prefs, SPEEDS, UNITS, type VoiceAct } from '../lib/prefs.svelte.ts';
import { QARIS, type Qari } from '../lib/qaris.ts';
import { juzOf } from '../lib/range.ts';
import { slipId } from '../lib/recitation.ts';
import type { OpenSlip } from '../lib/sitting.ts';
import { edge } from '../lib/theme.ts';
import type { LenUnit, Unit } from '../lib/types.ts';
import { voice } from '../lib/voice.svelte.ts';
import { canListen } from '../listen/model.svelte.ts';
import Icon from './Icon.svelte';
import RangePick from './RangePick.svelte';

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

let pick = $state<'from' | 'to' | 'a0' | 'a1' | null>(null);
let holding = $state(false);
let holdTimer: ReturnType<typeof setTimeout>;

function hold() {
	holding = true;
	holdTimer = setTimeout(() => {
		holding = false;
		void voice.finish();
	}, 800);
}
function release() {
	holding = false;
	clearTimeout(holdTimer);
}

const bgTone = $derived(
	voice.phase === 'paused'
		? 'still'
		: voice.phase !== 'on'
			? ''
			: voice.act === 'listen' || ['asks', 'corrects', 'helps'].includes(voice.tone)
				? 'qari'
				: voice.tone === 'lost'
					? 'lost'
					: voice.tone === 'between' || voice.tone === 'loading'
						? 'still'
						: 'you',
);

let root: HTMLElement | undefined = $state();
const focus = (el: HTMLElement) => el.focus({ preventScroll: true });
$effect(() => {
	void voice.phase;
	// the button that led here is gone, and the focus with it
	if (root && document.activeElement === document.body) focus(root);
});
$effect(() => {
	edge((voice.covering && bgTone) || 'paper');
	return () => edge('paper');
});
const found = $derived(voice.slips.length + voice.doubts.length);
/** For a screen reader, and only while the microphone is down: it would be heard as recitation. */
const told = $derived(
	voice.phase === 'paused'
		? t().vm.paused
		: voice.phase === 'done'
			? `${t().vm.over}. ${found ? `${t().vm.look}: ${num(found)}` : t().vm.noneNoticed}`
			: '',
);

/** An end of the range as it is read out: which end it is, and of what. */
const end = (side: 'from' | 'to', what: string) => `${t().vm[side]}: ${what}`;
const unitN = (n: number) => `${t().vm.units[voice.range.unit]} ${num(n)}`;

$effect(() => {
	if (!voice.covering) pick = null; // back closes Voice mode with the picker still open
});

const ayahNo = $derived(Number(voice.k.split(':')[1]));

const restatement = $derived.by(() => {
	const keys = voice.ayat;
	if (!keys.length) return [];
	const a = keys[0];
	const b = keys[keys.length - 1];
	const p0 = pageOfAyah(a);
	const p1 = pageOfAyah(b);
	const pages = p0 === p1 ? t().page(p0) : `${t().page(p0)}–${num(p1)}`;
	const j0 = juzOf(a);
	const j1 = juzOf(b);
	const juz = j0 === j1 ? `${t().vm.units.juz} ${num(j0)}` : `${t().vm.units.juz} ${num(j0)}–${num(j1)}`;
	return [`${refOf(a)} – ${refOf(b)}`, `${juz} · ${pages}`];
});
</script>

{#snippet list(slips: OpenSlip[])}
	<ul class="slips">
		{#each slips as { slip, text } (slipId(slip))}
			<li class={{ sound: slip.sound }}>
				<button type="button" onclick={() => void voice.inspect(slip)}>
					<b lang="ar" dir="rtl">{text}</b>
					<span>{t().about[slip.about]}</span>
					<small>{refOf(slip.k)}</small>
				</button>
			</li>
		{/each}
	</ul>
{/snippet}
{#snippet count(n: number)}<p class="tally" style:--n={String(n).length}><span>{num(n)}</span></p>{/snippet}

{#if voice.covering}
	<div
		bind:this={root}
		id="voice"
		class={['voice', bgTone]}
		role="dialog"
		aria-label={voice.ofMurajaah ? t().review : t().voice}
		tabindex="-1"
		lang={prefs.lang}
		dir={by('rtl', 'ltr')}
		{@attach focus}
	>
		<p class="told" role="status">{told}</p>
		<button class="v-close" aria-label={t().close} onclick={() => void voice.leave()}><Icon name="close" /></button>

		{#if voice.phase === 'setup'}
			<p class="say">
				<select
					aria-label={t().vm.what}
					value={voice.act}
					onchange={(e) => voice.setAct(e.currentTarget.value as VoiceAct)}
				>
					<option value="listen">{t().vm.sayActs.listen}</option>
					{#if canListen}
						<option value="drill">{t().vm.sayActs.drill}</option>
						<option value="ask">{t().vm.sayActs.ask}</option>
					{/if}
				</select>
				{#if voice.act === 'ask'}
					<select
						aria-label={t().vm.questions}
						value={voice.count}
						onchange={(e) => voice.setCount(Number(e.currentTarget.value))}
					>
						{#each upTo(20) as i}<option value={i}>{questionsN(i)}</option>{/each}
					</select>
					{t().vm.from.toLowerCase()}
				{/if}
				<select
					aria-label={t().vm.range}
					value={voice.range.unit}
					onchange={(e) => voice.useUnit(e.currentTarget.value as Unit)}
				>
					{#each UNITS as u (u)}<option value={u}>{t().vm.sayUnits[u]}</option>{/each}
				</select>
				{#if voice.range.unit === 'sura'}
					<span class="pair">
						<button type="button" class="pick" data-pick="from" aria-label={end('from', suraName(voice.range.from))} onclick={() => (pick = 'from')}>{suraName(voice.range.from)}</button>
						<button type="button" class="pick" data-pick="a0" aria-label={end('from', t().vm.ayah(voice.range.a0))} onclick={() => (pick = 'a0')}>{num(voice.range.a0)}</button>
					</span>
					{t().vm.to}
					<span class="pair">
						<button type="button" class="pick" data-pick="to" aria-label={end('to', suraName(voice.range.to))} onclick={() => (pick = 'to')}>{suraName(voice.range.to)}</button>
						<button type="button" class="pick" data-pick="a1" aria-label={end('to', t().vm.ayah(voice.range.a1))} onclick={() => (pick = 'a1')}>{num(voice.range.a1)}</button>
					</span>
				{:else if voice.range.unit !== 'all'}
					<button type="button" class="pick" data-pick="from" aria-label={end('from', unitN(voice.range.from))} onclick={() => (pick = 'from')}>{num(voice.range.from)}</button>
					{t().vm.to}
					<button type="button" class="pick" data-pick="to" aria-label={end('to', unitN(voice.range.to))} onclick={() => (pick = 'to')}>{num(voice.range.to)}</button>
				{/if}
				{#if voice.act === 'ask'}
					{t().vm.goOn}
					<select
						aria-label={t().vm.each}
						value={`${voice.len} ${voice.lenUnit}`}
						onchange={(e) => {
							const [n, u] = e.currentTarget.value.split(' ');
							voice.setLength(Number(n), u as LenUnit);
						}}
					>
						{#each LENS.ayah as i}<option value={`${i} ayah`}>{ayatN(i)}</option>{/each}
						{#each LENS.page as i}<option value={`${i} page`}>{pagesN(i)}</option>{/each}
					</select>
				{/if}
				{t().vm.withQari}
				<select
					aria-label={t().qari}
					value={prefs.qari}
					onchange={(e) => voice.setQari(e.currentTarget.value as Qari)}
				>
					{#each QARIS as q (q.id)}<option value={q.id}>{t().short[q.id]}</option>{/each}
				</select>
			</p>
			<p class="restate">{#each restatement as line (line)}<span>{line}</span>{/each}</p>
			<button type="button" class="v-go" onclick={() => voice.start()}>{t().vm.start[voice.act]}</button>
			{#if pick}<RangePick side={pick} onclose={() => (pick = null)} />{/if}
		{:else if voice.phase === 'done'}
			<p class="big">{num(found)}</p>
			<p class="unit">{t().vm.look}</p>
			<div class="scroll">
				{#if !found}<p class="none-slips">{t().vm.noneNoticed}</p>{/if}
				{#if voice.slips.length}{@render list(voice.slips)}{/if}
				{#if voice.doubts.length}
					<h3 class="apart">{t().plan.sounds(voice.doubts.length)}</h3>
					{@render list(voice.doubts)}
				{/if}
			</div>
			<p class="fine">{t().vm.mayBeWrong}</p>
			<div class="row2">
				{#if voice.ofMurajaah}
					<button type="button" class="strong" onclick={() => void voice.leave()}>{t().done}</button>
				{:else}
					<button type="button" onclick={() => voice.stopToSetup()}>{t().vm.change}</button>
					<button type="button" class="strong" onclick={() => voice.start()}>{t().vm.once}</button>
				{/if}
			</div>
		{:else}
			<button
				type="button"
				class="whole"
				aria-label={voice.phase === 'on' ? t().vm.pause : t().vm.resume}
				onclick={() => voice.toggle()}
			></button>
			<div class="see">
				<p class="status">
					{voice.statusText()}
					{#if voice.act === 'ask' && voice.questions.length}
						<span>{t().vm.qOf(voice.q + 1, voice.questions.length)}</span>
					{/if}
				</p>
				{#if voice.phase === 'paused'}
					<div class="glyph"><Icon name={voice.act === 'listen' ? 'play' : 'mic'} /></div>
					<p class="unit">{t().vm.resume}</p>
				{:else if voice.act === 'listen'}
					{@render count(ayahNo)}
					<p class="unit">{t().vm.left(ayatN(voice.left))}</p>
				{:else}
					{@render count(voice.left)}
					<p class="unit">
						{t().vm.left(t().vm.ayahUnit(voice.left))}{voice.pagesLeft > 1 ? ` · ${pagesN(voice.pagesLeft)}` : ''}
					</p>
				{/if}
				<p class="place">{refOf(voice.k)}</p>
				{#if voice.willRepeat}<p class="repeats">{t().vm.willRepeat}</p>{/if}
				{#if voice.act !== 'listen'}
					<p class="marks">
						{#each voice.slips.slice(-14) as { slip } (slipId(slip))}<i class={slip.about}></i>{/each}
						{#if voice.slips.length}
							<span>{num(voice.slips.length)} {t().vm.look}</span>
						{:else if !voice.doubts.length}
							<span>{t().vm.noneNoticed}</span>
						{/if}
					</p>
				{/if}
			</div>
			{#if voice.act === 'listen'}
				<div class="speeds" dir="ltr" role="radiogroup" aria-label={t().vm.speed}>
					{#each SPEEDS as x (x)}
						<label><input type="radio" name="speed" value={x} checked={prefs.speed === x} onchange={() => voice.setSpeed(x)} /><span>{num(x)}×</span></label>
					{/each}
				</div>
			{/if}
			<div class="keys" dir="ltr">
				{#each voice.keys as key (key.label)}
					<button type="button" onclick={() => key.press(voice)}><Icon name={key.icon} />{t().vm[key.label]}</button>
				{/each}
			</div>
			<div class="last">
				{#if voice.act === 'ask'}
					<button type="button" onclick={() => void voice.nextQuestion()}>{t().vm.nextQ}</button>
				{/if}
				{#if voice.act === 'listen'}
					<button type="button" class="end" onclick={() => voice.stopToSetup()}>{t().vm.stopListen}</button>
				{:else}
					<button
						type="button"
						class={['end', { holding }]}
						onpointerdown={hold}
						onpointerup={release}
						onpointerleave={release}
						onpointercancel={release}
						onclick={(e) => e.detail === 0 && void voice.finish()}
					>{t().vm.hold}</button>
				{/if}
			</div>
		{/if}
	</div>
{/if}

<style>
.voice {
	position: fixed;
	z-index: 8;
	inset: 0;
	height: 100dvh;
	display: flex;
	flex-direction: column;
	padding: calc(var(--top) + 60px) 24px calc(var(--bot) + 16px);
	background: var(--paper);
	color: var(--ink);
	outline: 0;
	transition:
		background 0.5s,
		color 0.5s;
}
.you,
.qari,
.lost {
	--ring: currentColor;
	--thumb: #ffffffb3;
	--thumb-held: #fff;
}
.told {
	position: absolute;
	width: 1px !important;
	height: 1px;
	overflow: hidden;
	clip-path: inset(50%);
	white-space: nowrap;
}
.voice > :global(*) {
	max-width: 560px;
	width: 100%;
	margin-inline: auto;
}
.v-close {
	position: absolute;
	z-index: 3;
	top: calc(var(--top) + 8px);
	inset-inline-end: 8px;
	width: 44px !important;
	max-width: 44px !important;
	height: 44px;
	display: grid;
	place-items: center;
	opacity: 0.75;
}
.you {
	background: light-dark(#0a6a5c, #0b3f37);
	color: #fff;
}
.qari {
	background: light-dark(#4347a8, #292c66);
	color: #fff;
}
.lost {
	background: light-dark(#a3261b, #6d1b13);
	color: #fff;
}
.still {
	background: var(--desk);
}
p {
	margin: 0;
}
/* what scrolls cuts off what is drawn around a choice: 6px of room on either side for the focus, and the words stay where they were */
.voice > .say,
.voice > .scroll {
	width: auto;
	max-width: none;
	margin-inline: max(-6px, 50% - 286px);
	padding-inline: 6px;
}
.say {
	flex: 1;
	align-content: safe center;
	font-size: clamp(1.7rem, 7.6vw, 2.5rem);
	line-height: 1.75;
	overflow-y: auto;
}
.say select,
.say .pick {
	appearance: none;
	font: inherit;
	color: var(--here);
	background: none;
	border: 0;
	border-bottom: 2px solid var(--here);
	border-radius: 0;
	padding: 0 0.1em;
	line-height: 1.35;
	cursor: pointer;
	field-sizing: content;
	width: auto;
	min-inline-size: 44px;
	max-inline-size: 100%;
	min-height: 44px;
	text-align: center;
}
/* kept on one line while it fits there */
.say .pair {
	display: inline-block;
	max-width: 100%;
}
.say option {
	font-size: 1rem;
	background: var(--raised);
	color: var(--ink);
}
.restate {
	margin-block: 0 12px;
	color: var(--soft);
	font-size: 1.05rem;
	line-height: 1.4;
	display: grid;
	gap: 2px;
}
.v-go {
	min-height: 68px;
	border-radius: 16px;
	background: var(--here);
	color: var(--paper);
	font-size: 1.25rem;
	font-weight: 600;
}
/* with the largest text there may be more than fits */
.voice:has(.see) {
	overflow-y: auto;
}
.whole {
	position: absolute;
	inset: 0;
	max-width: none !important;
}
.whole:focus-visible {
	outline-offset: -6px;
}
.see {
	container-type: inline-size;
	flex: 1 0 auto;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	text-align: center;
	pointer-events: none;
	position: relative;
}
.status {
	font-size: 1.375rem;
	font-weight: 600;
}
.status span {
	display: block;
	font-size: 1rem;
	font-weight: 400;
}
.big,
.tally {
	line-height: 1.05;
	font-weight: 600;
	font-variant-numeric: lining-nums tabular-nums;
}
.big {
	font-size: 5rem;
}
/* as large as its digits have room for, and in what height the words around it leave */
.tally {
	--size: min(var(--most, clamp(8rem, 46vw, 15rem)), 100cqi / (var(--n) * 0.6));
	container-type: size;
	flex: 1 1 3rem;
	max-height: calc(var(--size) * 1.05);
	width: 100%;
	display: grid;
	place-items: center;
}
.tally span {
	font-size: min(var(--size), 100cqb / 1.05);
}
.glyph {
	flex: 1 1 5rem;
	max-height: 12rem;
	padding-block: min(2rem, 4vh) min(1rem, 2vh);
}
.glyph :global(svg) {
	width: auto;
	height: 100%;
	aspect-ratio: 1;
	stroke-width: 1.2;
}
.unit {
	font-size: 1.25rem;
}
.place {
	margin-top: 1.4rem;
	font-size: 1.625rem;
	font-weight: 600;
}
.repeats {
	margin-top: 0.2rem;
}
.marks {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	align-items: center;
	gap: 7px;
	min-height: 2.4rem;
	margin-top: 0.4rem;
}
.marks i {
	width: 13px;
	height: 13px;
	border-radius: 50%;
	background: currentColor;
}
.marks .vowel,
.marks .letter {
	border-radius: 3px;
}
.marks span {
	margin-inline-start: 0.4rem;
}
.speeds {
	position: relative;
	display: flex;
	margin-bottom: 10px;
}
.speeds label {
	position: relative;
	flex: 1;
	min-height: 44px;
	display: grid;
	place-items: center;
	border-radius: 12px;
	font-variant-numeric: lining-nums tabular-nums;
	cursor: pointer;
}
.speeds input {
	position: absolute;
	inset: 0;
	margin: 0;
	opacity: 0;
	cursor: pointer;
}
.speeds label:has(:checked) {
	background: color-mix(in srgb, currentColor 22%, transparent);
	font-weight: 600;
}
.speeds label:has(:focus-visible) {
	outline: 2px solid currentColor;
	outline-offset: -2px;
}
.keys {
	position: relative;
	flex: none;
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 10px;
}
.keys button {
	min-height: 84px;
	border-radius: 16px;
	background: color-mix(in srgb, currentColor 14%, transparent);
	font-size: min(1.0625rem, 7.5vw);
	overflow-wrap: anywhere;
	display: grid;
	place-items: center;
	align-content: center;
	gap: 4px;
}
.keys :global(svg) {
	width: 28px;
	height: 28px;
}
.last {
	position: relative;
	flex: none;
	display: flex;
	gap: 10px;
	margin-top: 8px;
}
.last button {
	flex: 1;
	min-height: 50px;
	border-radius: 14px;
	font-size: 0.9375rem;
	user-select: none;
	-webkit-user-select: none;
}
.end {
	background: linear-gradient(currentColor, currentColor) no-repeat 0 100% / 0 3px;
}
.end.holding {
	background-size: 100% 3px;
	transition: background-size 0.8s linear;
}
/* it tells how long to hold, and is no decoration */
@media (prefers-reduced-motion: reduce) {
	.end.holding {
		transition-duration: 0.8s !important;
	}
}
.voice:has(.scroll) {
	padding-top: calc(var(--top) + 40px);
}
.scroll {
	flex: 1;
	overflow-y: auto;
	margin-top: 1rem;
	padding-top: 4px;
}
.slips {
	list-style: none;
	margin: 0;
	padding: 0;
	width: 100%;
}
.slips li {
	border-bottom: 1px solid var(--line);
}
.slips li button {
	width: 100%;
	display: grid;
	grid-template-columns: minmax(5.5rem, auto) 1fr auto;
	gap: 0.9rem;
	align-items: center;
	min-height: 52px;
	text-align: start;
}
.slips b {
	font:
		1.4rem / 1.9 Hafs,
		serif;
}
.slips span {
	color: var(--there);
	font-size: 0.9375rem;
}
.slips .sound span {
	color: var(--sound);
}
.slips small {
	color: var(--soft);
}
.none-slips {
	padding: 0.8rem 0;
	color: var(--soft);
}
.apart {
	margin: 1.4rem 0 0.2rem;
	color: var(--soft);
	font-size: 0.9375rem;
	font-weight: 400;
	text-align: start;
}
.fine {
	color: var(--soft);
	font-size: 0.875rem;
	padding: 0.5rem 0;
}
.row2 {
	display: flex;
	gap: 10px;
}
.row2 button {
	flex: 1;
	min-height: 58px;
	border-radius: 14px;
	color: var(--here);
}
.row2 .strong {
	background: var(--here);
	color: var(--paper);
	font-weight: 600;
}
@media (forced-colors: active) {
	.speeds label:has(:checked) {
		forced-color-adjust: none;
		background: Highlight;
		color: HighlightText;
	}
}
@media (max-height: 700px) {
	.tally {
		--most: 7rem;
	}
	.keys button {
		min-height: 66px;
	}
	.place {
		margin-top: 0.5rem;
	}
}
/* a phone on its side: the keys stand beside the count, not under it */
@media (max-height: 480px) and (min-width: 560px) {
	.voice:has(.see) {
		display: grid;
		grid-template: 1fr auto auto auto 1fr / 1fr 1fr;
		column-gap: 24px;
		padding-top: calc(var(--top) + 16px);
	}
	.see {
		grid-area: 1 / 1 / -1 / 2;
	}
	.speeds,
	.keys,
	.last {
		grid-column: 2;
	}
	.speeds {
		grid-row: 2;
	}
	.keys {
		grid-row: 3;
	}
	.last {
		grid-row: 4;
	}
}
</style>
