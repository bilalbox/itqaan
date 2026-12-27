<!-- opens the settings; it glows while a newer version waits there -->
<script lang="ts">
import { t } from '../lib/i18n.ts';
import { update } from '../lib/update.svelte.ts';
import Icon from './Icon.svelte';

let { settings, ...rest }: { settings: () => void; 'data-a'?: string } = $props();
</script>

<button
	type="button"
	{...rest}
	class={{ glows: update.ready }}
	aria-label={update.ready ? `${t().settings}: ${t().newer}` : t().settings}
	onclick={settings}><Icon name="gear" /></button
>
