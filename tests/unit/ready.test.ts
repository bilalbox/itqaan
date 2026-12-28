// From the tap until a recitation can be followed, in murājaʿah and in Voice mode: how it can go.
import { beforeEach, expect, test, vi } from 'vitest';
import type { Microphone } from '../../src/lib/microphone.ts';
import type { Listener } from '../../src/listen/listener.ts';
import { onDevice } from './device.ts';

const model = vi.hoisted(() => ({
	open: async (_told: (part: number) => void): Promise<void> => {},
	isOpen: false,
}));
vi.mock('../../src/listen/model.svelte.ts', () => ({
	modelIsOpen: () => model.isOpen,
	openModel: (told: (part: number) => void) => model.open(told),
	voice: async () => ({ words: [], swaps: [], page: [] }),
	write: () => '',
}));
vi.mock('../../src/lib/qari.svelte.ts', () => ({ prime() {}, silence() {} }));

const { getReady, letGo } = await import('../../src/lib/hearing.ts');
const { prefs } = await import('../../src/lib/prefs.svelte.ts');
const { ui } = await import('../../src/lib/ui.svelte.ts');

beforeEach(() => {
	onDevice();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	model.open = async () => {};
	model.isOpen = false;
	prefs.listened = false;
	ui.tip = '';
});
/** the microphone, as it is asked for */
function begin(mic: { open?(): Promise<boolean>; start?(): Promise<void> } = {}) {
	const now = { over: false, allowed: 0, loading: 0, dropped: 0 };
	const how = getReady(
		{
			open: async () => true,
			async start() {},
			fresh() {},
			keep: () => now.dropped++,
			...mic,
		} as unknown as Microphone,
		{
			qari: false,
			over: () => now.over,
			loading: () => now.loading++,
			allowed: () => now.allowed++,
		},
	);
	return { now, how };
}
const refused = async () => {
	throw Error('refused');
};

test('ready once the microphone is allowed and the model is there, and remembered for the next time', async () => {
	model.open = async (told) => told(0.5);
	const { now, how } = begin();
	expect(await how).toBe('ready');
	expect([now.allowed, prefs.listened]).toEqual([1, true]);
	expect(ui.tip, 'how far the download is').toContain('Quran Lab');
});
test('what is said before the model is there does not count, and the reader is told to wait', async () => {
	model.open = async (told) => {
		told(0.5);
		told(1);
	};
	const first = begin();
	expect(await first.how).toBe('ready');
	expect([first.now.loading, first.now.dropped], 'at once, and when the download is over').toEqual([2, 1]);
	model.isOpen = true;
	model.open = async () => {};
	const next = begin();
	expect(await next.how).toBe('ready');
	expect([next.now.loading, next.now.dropped]).toEqual([0, 0]);
});
test('a microphone that is refused is told apart from a model that cannot be had', async () => {
	const { now, how } = begin({ open: refused });
	expect([await how, now.allowed]).toEqual(['deaf', 0]);
	model.open = refused;
	expect(await begin().how).toBe('failed');
	expect(prefs.listened).toBe(false);
});
test('whoever stops meanwhile is told of nothing', async () => {
	expect(await begin({ open: async () => false }).how).toBe('over');
	model.open = refused;
	const { now, how } = begin();
	now.over = true;
	expect(await how).toBe('over');
	model.open = async (told) => told(0.5);
	const again = begin();
	again.now.over = true;
	expect(await again.how).toBe('over');
	expect([ui.tip, prefs.listened]).toEqual(['', false]);
});
test('the listening before it is judged first: the SDK has one take open at a time', async () => {
	const { promise, resolve } = Promise.withResolvers<void>();
	void letGo({ stop: () => promise } as Listener);
	let ready = false;
	const { how } = begin();
	void how.then(() => {
		ready = true;
	});
	await new Promise((ok) => setTimeout(ok, 10));
	expect(ready).toBe(false);
	resolve();
	expect(await how).toBe('ready');
});
