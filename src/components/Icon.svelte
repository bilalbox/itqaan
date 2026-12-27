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
	before: '<path d="M18 6v12l-9-6zM6 6v12" fill="currentColor"/>',
	after: '<path d="M6 6v12l9-6zM18 6v12" fill="currentColor"/>',
	back: '<path d="M9 7L4.5 11.5 9 16M5 11.5h9.5a5 5 0 0 1 0 10H12"/>',
	again: '<path d="M19 12a7 7 0 1 1-2.2-5.1M19 3.5V8h-4.5"/>',
	help: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
	mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
	gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.85 1.85M16.65 16.65l1.85 1.85M18.5 5.5l-1.85 1.85M7.35 16.65L5.5 18.5"/><circle cx="12" cy="12" r="6.6"/>',
};
</script>

<script lang="ts">
	let { name }: { name: keyof typeof paths } = $props();
</script>

<svg viewBox="0 0 24 24" aria-hidden="true">{@html paths[name]}</svg>
