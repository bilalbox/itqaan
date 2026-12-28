<script lang="ts">
import { t } from '../lib/i18n.ts';
import { ear, listen, quiet } from '../lib/listen.svelte.ts';
import { prefs } from '../lib/prefs.svelte.ts';
import { hideAll, revealAll, setMode, step } from '../lib/review.ts';
import { ui } from '../lib/ui.svelte.ts';
import { canListen } from '../listen/model.svelte.ts';
import Icon from './Icon.svelte';

const HOLD = 500; // ms: longer than for a word, as it is about a whole page
let timer: ReturnType<typeof setTimeout>;
let held = false; // letting go of the button then does no more
function press(e: PointerEvent, by: 1 | -1) {
	letGo();
	held = false;
	if (e.button) return;
	timer = setTimeout(() => {
		held = true;
		navigator.vibrate?.(8);
		if (by > 0) revealAll();
		else hideAll();
	}, HOLD);
}
const letGo = () => clearTimeout(timer);
function tap(e: MouseEvent, by: 1 | -1) {
	letGo();
	if (held && e.detail) return; // a keyboard's press has no detail, and is never held
	step(by);
}
</script>

<!-- + stays under the same thumb in every language: only the words are in the reader's -->
<div id="bar" lang={prefs.lang} hidden={ui.mode !== 'review' || ui.strip}>
	<span>
		{#each [1, -1] as const as by (by)}
			<button
				data-s={by}
				aria-label={by > 0 ? t().plus : t().minus}
				title={by > 0 ? t().plusHold : t().minusHold}
				disabled={by < 0 && !ui.canHide}
				onpointerdown={(e) => press(e, by)}
				onpointerup={letGo}
				onpointerleave={letGo}
				onpointercancel={letGo}
				onclick={(e) => tap(e, by)}><Icon name={by > 0 ? 'plus' : 'minus'} /></button
			>
		{/each}
	</span>
	<span>
		{#if canListen}<button
			data-ear={ear.on}
			aria-pressed={ear.on === 'on'}
			aria-label={ear.on ? t().listening : t().listen}
			style:--lv={ear.level.toFixed(2)}
			onclick={() => (ear.on ? quiet() : listen())}><Icon name="mic" /></button
		>{/if}
		<button data-s="0" onclick={() => setMode('read')}>{t().done}</button>
	</span>
</div>
