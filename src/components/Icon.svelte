<script lang="ts" module>
const paths = {
	next: '<path d="M15 5l-7 7 7 7"/>',
	prev: '<path d="M9 5l7 7-7 7"/>',
	close: '<path d="M6 6l12 12M18 6L6 18"/>',
	plus: '<path d="M12 5v14M5 12h14"/>',
	minus: '<path d="M5 12h14"/>',
	find: '<circle cx="10.5" cy="10.5" r="6.2"/><path d="M15.2 15.2L20 20"/>',
	play: '<path d="M8 5.5v13l10.5-6.5z"/>',
	stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/>',
	mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
	gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.85 1.85M16.65 16.65l1.85 1.85M18.5 5.5l-1.85 1.85M7.35 16.65L5.5 18.5"/><circle cx="12" cy="12" r="6.6"/>',
};
</script>

<script lang="ts">
	let { name }: { name: keyof typeof paths } = $props();
</script>

<svg viewBox="0 0 24 24" aria-hidden="true">{@html paths[name]}</svg>
