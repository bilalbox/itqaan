<!-- Raised from the head of the page: to the quarter, ḥizb or juzʾ before or after, or to any ḥizb. It stays while the reader steps, and
     remembers where they stepped to: a part may begin in the middle of a page, whose top is still in the one before. -->
<script lang="ts">
import { pageOfAyah } from '../lib/data.ts';
import { outside } from '../lib/dom.ts';
import { by, t } from '../lib/i18n.ts';
import { fraction, neighbour, type Part, standing } from '../lib/parts.ts';
import { prefs } from '../lib/prefs.svelte.ts';
import { visit } from '../lib/turn.ts';
import { ui } from '../lib/ui.svelte.ts';
import Icon from './Icon.svelte';
import PartList from './PartList.svelte';

const PARTS: readonly Part[] = ['quarter', 'hizb', 'juz'];
let at = $state(ui.parts!);
const now = $derived(standing(at));
let box: HTMLDialogElement;

function show(dialog: HTMLDialogElement) {
	dialog.showModal();
	dialog.focus({ preventScroll: true });
	return outside(dialog);
}
function step(k: string | null) {
	if (!k) return;
	at = k;
	visit(pageOfAyah(k), k);
}
function pick(k: string) {
	step(k);
	box.close();
}
function closed() {
	ui.parts = null;
	// the focus went back to the head of the page: without a keyboard it is of no use there, and would take the space bar
	const on = document.activeElement;
	if (!ui.walking && on instanceof HTMLElement && on.matches('.where')) on.blur();
}
</script>

<dialog
	id="parts"
	bind:this={box}
	tabindex="-1"
	lang={prefs.lang}
	dir={by('rtl', 'ltr')}
	aria-labelledby="parts-now"
	{...({ closedby: 'any' } as Record<string, string>)}
	onclose={closed}
	{@attach show}
>
	<div class="sheet">
		<header>
			<h2 id="parts-now" aria-live="polite">{t().juz(now.juz)} · {t().hizb(now.hizb)} {fraction(now.quarters)}</h2>
			<button type="button" class="done" onclick={() => box.close()}>{t().done}</button>
		</header>
		<div class="steps">
			{#each PARTS as part (part)}
				{const prev = $derived(neighbour(part, at, -1))}
				{const next = $derived(neighbour(part, at, 1))}
				<div>
					<button type="button" data-step="-{part}" aria-label={t().prevPart[part]} disabled={!prev} onclick={() => step(prev)}><Icon name="prev" /></button>
					<span aria-hidden="true">{t().part[part]}</span>
					<button type="button" data-step={part} aria-label={t().nextPart[part]} disabled={!next} onclick={() => step(next)}><Icon name="next" /></button>
				</div>
			{/each}
		</div>
		<div class="all"><PartList {at} {pick} /></div>
	</div>
</dialog>

<style>
dialog {
	width: min(100%, 560px);
	max-width: 100%;
	height: min(60dvh, 560px);
	max-height: 100dvh;
	margin: auto auto 0;
	padding: 0;
	border: 0;
	border-radius: 16px 16px 0 0;
	background: var(--raised);
	color: var(--ink);
	outline: 0;
	overflow: hidden;
}
dialog::backdrop {
	background: #12110d33;
}
.sheet {
	height: 100%;
	display: flex;
	flex-direction: column;
}
header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	padding: 8px 18px 0;
}
h2 {
	margin: 0;
	font-size: 1.0625rem;
	font-weight: 600;
}
.done {
	min-height: 44px;
	padding: 0 8px;
	color: var(--here);
	font-weight: 600;
}
.steps {
	display: grid;
	grid-template-columns: repeat(3, 1fr);
	gap: 6px;
	padding: 4px 12px 10px;
	border-bottom: 1px solid var(--line);
}
.steps div {
	display: grid;
	grid-template: auto auto / 1fr 1fr;
	justify-items: center;
}
.steps span {
	grid-area: 1 / 1 / auto / -1;
	color: var(--soft);
	font-size: 0.875rem;
}
.steps button {
	display: grid;
	place-items: center;
	width: 100%;
	height: 44px;
	border-radius: 10px;
	color: var(--here);
}
.steps button:disabled {
	color: var(--line);
	cursor: default;
}
.steps button:active:enabled {
	background: var(--here-wash);
}
[dir="ltr"] .steps :global(svg) {
	rotate: 180deg;
}
.all {
	flex: 1;
	overflow-y: auto;
	overscroll-behavior: contain;
	scrollbar-width: thin;
	padding: 6px 8px calc(var(--bot) + 8px);
}
</style>
