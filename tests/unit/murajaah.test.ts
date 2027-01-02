// Listening in murājaʿah turned off and on again while what was said before is still being judged.
import { expect, test, vi } from 'vitest';

const made = vi.hoisted(() => ({ listeners: 0 }));
vi.mock('../../src/listen/listener.ts', () => ({
	Listener: class {
		rested = true;
		constructor() {
			made.listeners++;
		}
		text() {}
		seek() {}
		push() {}
		async stop() {}
	},
}));
vi.mock('../../src/listen/model.svelte.ts', () => ({
	canListen: true,
	judgeTake: async () => [],
	modelIsOpen: () => true,
	openModel: async () => {},
	openSession: () => ({}),
	voice: async () => ({ words: [], swaps: [], page: [] }),
	write: () => '',
}));
vi.mock('../../src/lib/microphone.ts', () => ({
	Microphone: class {
		rate = 16000;
		open = async () => true;
		async start() {}
		fresh() {}
		follow() {}
		close() {}
	},
}));
vi.mock('../../src/lib/qari.svelte.ts', () => ({
	stop() {},
	silence() {},
	prime() {},
	overheard: () => false,
	correct: async () => 'never',
}));
vi.mock('../../src/lib/pager.ts', () => ({ open: () => [9] }));
vi.mock('../../src/lib/turn.ts', () => ({ onRest() {}, turn() {} }));
vi.mock('../../src/lib/paint.ts', () => ({ repaint: async () => {} }));
vi.mock('../../src/lib/view.ts', () => ({ ayat: () => [], explain() {} }));
vi.mock('../../src/lib/menu.svelte.ts', () => ({ dismiss() {} }));
vi.mock('../../src/lib/recordings.ts', () => ({ keepAhead: async () => {} }));
vi.stubGlobal('fetch', async () => Response.json({ v: {} }));

test('only the listening that is still wanted begins', async () => {
	const { listen, quiet } = await import('../../src/lib/listen.svelte.ts');
	const { letGo } = await import('../../src/lib/hearing.ts');
	let judged = () => {};
	void letGo({ stop: () => new Promise<void>((ok) => (judged = ok)) } as unknown as Parameters<
		typeof letGo
	>[0]);
	const tick = () => new Promise((ok) => setTimeout(ok, 5));
	const first = listen();
	await tick();
	quiet();
	const second = listen();
	await tick();
	expect(made.listeners).toBe(0);
	judged();
	await Promise.all([first, second]);
	expect(made.listeners).toBe(1);
	quiet();
});
