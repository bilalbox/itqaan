<script lang="ts">
import type { Snippet } from 'svelte';
import Icon from './Icon.svelte';

let { label, children }: { label: string; children: Snippet } = $props();
</script>

<details><summary>{label}<Icon name="next" /></summary>{@render children()}</details>
