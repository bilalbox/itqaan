// Done in murājaʿah while the last words are still being judged: they count, and the reader is asked how it went only if it does not
// interrupt them. The listener is stood in for, and so is all that draws.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Event, Listening } from '../../src/listen/listener.ts';
import { onDevice } from './device.ts';

const made = vi.hoisted(() => ({
	to: null as Listening | null,
	turn: 0,
	/** ms the last take takes to be judged */
	slow: 0,
	/** what turns out to have been said in it */
	last: () => {},
}));
vi.mock('../../src/listen/listener.ts', () => ({
	Listener: class {
		rested = true;
		constructor(to: Listening) {
			made.to = to;
		}
		text(_: unknown, __: number, turn: number) {
			made.turn = turn;
		}
		seek = this.text.bind(this, null);
		more() {}
		push() {}
		async stop() {
			await new Promise((ok) => setTimeout(ok, made.slow));
			made.last();
		}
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
	correct: async () => 'never',
	overheard: () => false,
	player: {},
	prime() {},
	silence() {},
	stop() {},
}));
vi.mock('../../src/lib/home.ts', () => ({}));
vi.mock('../../src/lib/menu.svelte.ts', () => ({ chooser: {}, dismiss() {} }));
vi.mock('../../src/lib/notes.svelte.ts', () => ({ notes: {} }));
vi.mock('../../src/lib/pager.ts', () => ({ isNext: () => false, open: () => [604], redraw() {} }));
vi.mock('../../src/lib/paint.ts', () => ({ repaint: async () => {} }));
vi.mock('../../src/lib/recordings.ts', () => ({ keepAhead: async () => {} }));
vi.mock('../../src/lib/surface.ts', () => ({ close() {} }));
vi.mock('../../src/lib/turn.ts', () => ({ onRest() {} }));
vi.mock('../../src/lib/view.ts', () => ({ ayat: () => [], explain() {} }));
vi.mock('../../src/lib/voice.svelte.ts', () => ({ voice: { abandon() {} } }));
const files = async (path: string) => new Response(readFileSync(`public/${path.replace(/^\//, '')}`));
vi.stubGlobal('fetch', files);
vi.stubGlobal('document', { hidden: false });

const { ayahSize, ayatOf, loadIndex, pageData } = await import('../../src/lib/data.ts');
const { els } = await import('../../src/lib/dom.ts');
const { listen } = await import('../../src/lib/listen.svelte.ts');
const { planning } = await import('../../src/lib/planning.svelte.ts');
const { setMode } = await import('../../src/lib/review.ts');
const { ui } = await import('../../src/lib/ui.svelte.ts');
const { weak } = await import('../../src/lib/weak.svelte.ts');
await loadIndex();
await pageData(604);
els.settings = { open: false } as HTMLDialogElement;
const size = ayatOf(604).reduce((n, k) => n + ayahSize(k), 0);
const words = (from: number, to: number): Event[] =>
	Array.from({ length: to - from }, (_, i) => ({ type: 'word', i: from + i }));

beforeEach(() => {
	onDevice();
	vi.stubGlobal('fetch', files);
	vi.stubGlobal('document', { hidden: false });
	vi.useFakeTimers();
	planning.clear();
	planning.later();
	planning.set(new Map([[604, 'firm']]), 30);
	weak.clear();
	ui.finding = false;
});
afterEach(() => vi.useRealTimers());

/** recites page 604 but for its last word, and presses Done when that has been said and is not judged yet */
async function done(slow: number) {
	setMode('review');
	await listen();
	made.to!.onHeard(words(0, size - 1), made.turn);
	made.slow = slow;
	made.last = () => made.to!.onHeard(words(size - 1, size), made.turn);
	setMode('read');
	expect(ui.mode, 'back on the page at once').toBe('read');
	expect(planning.asking).toBe(false);
}
const state = () => [planning.waiting.map((x) => x.p), planning.asking];

test('the page counts with its last word, and the question follows', async () => {
	await done(500);
	await vi.advanceTimersByTimeAsync(600);
	expect(state()).toEqual([[604], true]);
});
test('after three seconds the question waits on the home line', async () => {
	await done(4000);
	await vi.advanceTimersByTimeAsync(4100);
	expect(state()).toEqual([[604], false]);
});
test('it does not come over home, or over another recitation', async () => {
	await done(500);
	ui.finding = true;
	await vi.advanceTimersByTimeAsync(600);
	expect(state()).toEqual([[604], false]);
	ui.finding = false;
	planning.clear();
	planning.set(new Map([[604, 'firm']]), 30);
	await done(500);
	setMode('review');
	await vi.advanceTimersByTimeAsync(600);
	expect(state()).toEqual([[604], false]);
	setMode('read');
});
test('a word missed in the last take is marked weak', async () => {
	await done(500);
	const [k] = ayatOf(604);
	made.last = () => made.to!.onSounds([{ k, w: 1, cls: '', was: [], heard: [], t: '', units: [], at: 0 }]);
	await vi.advanceTimersByTimeAsync(600);
	expect(Object.keys(weak.marks)).toEqual([`${k}/1`]);
});
