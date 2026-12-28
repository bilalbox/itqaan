<!-- opens the settings; it glows while a newer version waits there, of itqaan or of its Android app -->
<script lang="ts">
import { appUpdate } from '../lib/app-update.svelte.ts';
import { t } from '../lib/i18n.ts';
import { update } from '../lib/update.svelte.ts';
import Icon from './Icon.svelte';

let { settings, ...rest }: { settings: () => void; 'data-a'?: string } = $props();
const newer = $derived(update.ready ? t().newer : appUpdate.due ? t().appNewer : '');
</script>

<button
	type="button"
	{...rest}
	class={{ glows: !!newer }}
	aria-label={newer ? `${t().settings}: ${newer}` : t().settings}
	onclick={settings}><Icon name="gear" /></button
>
