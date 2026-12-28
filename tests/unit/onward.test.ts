// Listening in murājaʿah over pages that are due: where the reader is taken once a page has been recited.
import { beforeEach, expect, test, vi } from 'vitest';

const made = vi.hoisted(() => ({
	heard: (_events: object[], _turn: number) => {},
	round: 0,
	gone: [] as number[],
	turned: 0,
	next: null as number | null,
	route: null as number[] | null,
}));
vi.mock('../../src/listen/listener.ts', () => ({
	Listener: class {
		rested = true;
		constructor(o: { onHeard: typeof made.heard }) {
			made.heard = o.onHeard;
		}
		text(_: object, __: number, round: number) {
			made.round = round;
		}
		more() {}
		seek(_: number, round: number) {
			made.round = round;
		}
		push() {}
		async stop() {}
	},
}));
vi.mock('../../src/listen/model.svelte.ts', () => ({
	canListen: true,
	judgeTake: async () => [],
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
vi.mock('../../src/lib/pager.ts', () => ({
	open: () => [9],
	beside: () => 10,
	goPage: (p: number) => made.gone.push(p),
}));
vi.mock('../../src/lib/planning.svelte.ts', () => ({
	planning: {
		get route() {
			return made.route;
		},
		after: () => made.next,
	},
}));
vi.mock('../../src/lib/turn.ts', () => ({ onRest() {}, turn: () => made.turned++ }));
vi.mock('../../src/lib/view.ts', () => ({ ayat: () => ['9:1'], explain() {} }));
vi.mock('../../src/lib/menu.svelte.ts', () => ({ dismiss() {} }));
vi.mock('../../src/lib/recordings.ts', () => ({ keepAhead: async () => {} }));
vi.stubGlobal('fetch', async (url: string) => {
	const p = Number(/p(\d+)\.json/.exec(url)?.[1]);
	return Response.json({ v: { [`${p}:1`]: { w: [{ t: 'a' }], mt: [] } } });
});

const { listen, quiet } = await import('../../src/lib/listen.svelte.ts');
const { recitation } = await import('../../src/lib/recitation.ts');
const { prefs } = await import('../../src/lib/prefs.svelte.ts');
const { ui } = await import('../../src/lib/ui.svelte.ts');

/** the page's one word is recited, or the next page's */
async function say(i = 0) {
	vi.useRealTimers();
	recitation.begin();
	await listen();
	vi.useFakeTimers();
	made.heard([{ type: 'word', i }], made.round);
	await vi.advanceTimersByTimeAsync(3000);
	vi.useRealTimers();
	const { tip } = ui;
	quiet();
	return tip;
}
beforeEach(() => {
	Object.assign(made, { gone: [], turned: 0, next: null, route: null });
	ui.mode = 'review';
	prefs.page = 9;
});

test('outside the plan the page turns', async () => {
	await say();
	expect([made.turned, made.gone]).toEqual([1, []]);
});
test('it turns when the next page is the one that is due', async () => {
	Object.assign(made, { route: [9, 10], next: 10 });
	await say();
	expect([made.turned, made.gone]).toEqual([1, []]);
});
test('a page further off is gone to', async () => {
	Object.assign(made, { route: [9, 590], next: 590 });
	await say();
	expect([made.turned, made.gone]).toEqual([0, [590]]);
});
test('after the last one it stays, and says so', async () => {
	Object.assign(made, { route: [9], next: null });
	expect(await say()).toContain('إنهاء');
	expect([made.turned, made.gone]).toEqual([0, []]);
});
test('a reader who goes straight on is followed', async () => {
	Object.assign(made, { route: [9, 590], next: 590 });
	await say(1);
	expect([made.turned, made.gone]).toEqual([1, []]);
});
