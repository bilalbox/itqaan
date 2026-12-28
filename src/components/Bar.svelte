<script lang="ts">
import { t } from '../lib/i18n.ts';
import { ear, listen, quiet } from '../lib/listen.svelte.ts';
import { prefs } from '../lib/prefs.svelte.ts';
import { setMode, step } from '../lib/review.ts';
import { ui } from '../lib/ui.svelte.ts';
import { canListen } from '../listen/model.svelte.ts';
import Icon from './Icon.svelte';
</script>

<!-- + stays under the same thumb in every language: only the words are in the reader's -->
<div id="bar" lang={prefs.lang} hidden={ui.mode !== 'review' || ui.strip}>
	<span>
		<button data-s="1" aria-label={t().plus} onclick={() => step(1)}><Icon name="plus" /></button>
		<button data-s="-1" aria-label={t().minus} disabled={!ui.canHide} onclick={() => step(-1)}><Icon name="minus" /></button>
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
