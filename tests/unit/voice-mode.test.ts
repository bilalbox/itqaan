// Voice mode's sitting as its controls drive it: what becomes of the take still open, of the place, and of taps that come while
// something is being judged. The listener, the microphone and the qari are stood in for; the judge is not tested again here.
import { readFileSync } from 'node:fs';
import { beforeEach, expect, test, vi } from 'vitest';
import { slipId } from '../../src/lib/recitation.ts';
import type { Event, Listening } from '../../src/listen/listener.ts';

const stage = vi.hoisted(() => ({
	/** the listeners made, in order */
	made: [] as Fake[],
	/** what the qari was asked to say, and how that goes */
	said: [] as string[],
	qari: async (_k: string): Promise<string> => 'done',
	mic: null as null | { lost(): void; tick(now: number): void },
	pushed: 0,
}));
interface Fake {
	to: Listening;
	turn: number;
	pos: number;
	/** what the last take turns out to hold, once the listener is stopped */
	last: () => void | Promise<void>;
}
vi.mock('../../src/listen/listener.ts', () => ({
	Listener: class implements Fake {
		turn = 0;
		pos = 0;
		last = () => {};
		rested = true;
		constructor(readonly to: Listening) {
			stage.made.push(this);
		}
		text(_: unknown, pos: number, turn: number) {
			this.pos = pos;
			this.turn = turn;
		}
		seek = this.text.bind(this, null);
		more() {}
		recall() {}
		push() {
			stage.pushed++;
		}
		async stop() {
			await Promise.resolve();
			await this.last();
		}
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
		#early = 1;
		constructor(to: { lost(): void; tick(now: number): void }) {
			stage.mic = to;
		}
		open = async () => true;
		async start() {}
		fresh() {}
		keep() {
			this.#early = 0;
		}
		follow(f: (x: Float32Array, lag: number) => void) {
			for (; this.#early; this.#early--) f(new Float32Array(1), 0);
		}
		close() {}
	},
}));
vi.mock('../../src/lib/qari.svelte.ts', () => ({
	correct: async () => 'never',
	overheard: () => false,
	pauseVoice: () => false,
	playVoiceAyah: (k: string) => {
		stage.said.push(k);
		return stage.qari(k);
	},
	playVoiceSegment: ({ k }: { k: string }) => {
		stage.said.push(k);
		return stage.qari(k);
	},
	prime() {},
	resumeVoice: async () => 'stopped',
	silence() {},
	stop() {},
}));
vi.mock('../../src/lib/home.ts', () => ({ layVoice() {}, liftVoice() {} }));
vi.mock('../../src/lib/listen.svelte.ts', () => ({ quiet() {} }));
vi.mock('../../src/lib/menu.svelte.ts', () => ({ dismiss() {} }));
vi.mock('../../src/lib/pager.ts', () => ({ fill: async () => {}, goPage() {}, redraw() {} }));
vi.mock('../../src/lib/paint.ts', () => ({ repaint: async () => {} }));
vi.mock('../../src/lib/surface.ts', () => ({ close() {} }));
vi.mock('../../src/lib/view.ts', () => ({ explain() {}, point() {} }));
vi.mock('../../src/lib/recordings.ts', () => ({ keepAhead: async () => {}, recording: async () => null }));
vi.stubGlobal('fetch', async (path: string) => new Response(readFileSync(`public${path}`)));

const { ayahSize, ayatOf, loadIndex } = await import('../../src/lib/data.ts');
await loadIndex();
const { voice } = await import('../../src/lib/voice.svelte.ts');
const { planning } = await import('../../src/lib/planning.svelte.ts');
const { weak } = await import('../../src/lib/weak.svelte.ts');
const { ui } = await import('../../src/lib/ui.svelte.ts');

const words = (from: number, to: number): Event[] =>
	Array.from({ length: to - from }, (_, i) => ({ type: 'word', i: from + i }));
/** the listener now following */
const now = () => stage.made.at(-1)!;
const following = (n: number) => vi.waitFor(() => expect(stage.made).toHaveLength(n));
/** lets what is under way go on */
const settle = () => vi.advanceTimersByTimeAsync(20);

async function recite(a0: number, a1: number) {
	voice.enter();
	voice.setAct('drill');
	voice.range = { unit: 'sura', from: 2, to: 2, a0, a1 };
	voice.start();
	await following(1);
	await settle();
	return now();
}
async function ask(count: number, len = 3) {
	voice.enter();
	voice.setAct('ask');
	voice.range = { unit: 'sura', from: 2, to: 2, a0: 100, a1: 160 };
	voice.setCount(count);
	voice.setLength(len, 'ayah');
	voice.start();
	await following(1);
	await settle();
	return now();
}
/** 2:58 with its third word left out: that is known only once the take is judged */
function slipIn(l: Fake) {
	l.to.onHeard([...words(0, 2), ...words(3, 6)], l.turn);
	l.last = () => l.to.onJudged([{ type: 'skip', i: 2 }], l.turn);
}
beforeEach(() => {
	voice.abandon();
	weak.clear();
	vi.useFakeTimers({ shouldAdvanceTime: true });
	Object.assign(stage, { made: [], said: [], pushed: 0, qari: async () => 'done' });
});

test.each([
	['Hold to finish', 'done', () => voice.finish()],
	['Close', 'done', () => voice.leave()],
	['pause', 'paused', () => voice.pause()],
	['a lost microphone', 'done', () => stage.mic!.lost()],
	['five minutes of nothing', 'done', () => stage.mic!.tick(performance.now() + 301_000)],
])('%s keeps what the take still open is found to hold', async (_, phase, end) => {
	slipIn(await recite(58, 60));
	await end();
	await settle();
	expect(voice.phase).toBe(phase);
	expect(voice.slips.map((s) => slipId(s.slip))).toEqual(['2:58/2']);
	expect(weak.marks['2:58/2']).toBeDefined();
});

test('with nothing recited: Close leads to the mushaf, five minutes to the setup, a lost microphone to the mushaf', async () => {
	await recite(58, 60);
	await voice.leave();
	expect(voice.open).toBe(false);
	stage.made.length = 0;
	await recite(58, 60);
	stage.mic!.tick(performance.now() + 301_000);
	await settle();
	expect([voice.open, voice.phase]).toEqual([true, 'setup']);
	expect(ui.tip).not.toBe('');
	stage.made.length = 0;
	await recite(58, 60);
	stage.mic!.lost();
	await settle();
	expect(voice.open).toBe(false);
});

test('a drill ends with the take that holds its last word, not with one before it that is judged late', async () => {
	const l = await recite(58, 58);
	l.to.onHeard(words(0, 24), l.turn);
	l.to.onSettled!(l.turn, 5);
	await settle();
	expect(voice.phase).toBe('on');
	l.last = () => l.to.onJudged([{ type: 'skip', i: 7 }], l.turn);
	l.to.onSettled!(l.turn, 999);
	await settle();
	expect(voice.phase).toBe('done');
});

test('pausing after the last word finishes the drill once that take is judged', async () => {
	const l = await recite(58, 58);
	l.to.onHeard(words(0, 5), l.turn);
	l.last = () => l.to.onSettled!(l.turn, 999);
	await voice.pause();
	await settle();
	expect(voice.phase).toBe('done');
});

test('going on after a pause goes on from the place, also far into the range', async () => {
	await recite(58, 83);
	voice.n = 20; // 2:78, three pages on
	await voice.pause();
	voice.resume();
	await following(2);
	await settle();
	expect(voice.k).toBe('2:78');
	expect(now().pos).toBeGreaterThan(0);
});

test('taps while a pause is being judged leave the screen saying what is so', async () => {
	const l = await recite(58, 60);
	let judged = () => {};
	l.last = () => new Promise<void>((ok) => (judged = ok));
	voice.toggle();
	voice.toggle();
	voice.toggle();
	await settle();
	judged();
	await settle();
	expect([voice.phase, stage.made.length]).toEqual(['paused', 1]);
	voice.toggle();
	await following(2);
	await settle();
	expect([voice.phase, voice.tone]).toEqual(['on', 'you']);
});

test('what is said while the model loads is followed', async () => {
	await recite(58, 60);
	expect(stage.pushed).toBe(1);
});

test('Back, while the end of the stretch is being judged, goes on listening', async () => {
	const l = await recite(58, 58);
	l.to.onHeard(words(0, 5), l.turn);
	const before = l.turn;
	voice.back();
	l.to.onSettled!(before, 999);
	await settle();
	expect(voice.phase).toBe('on');
});

test.each(['nextQuestion', 'again'] as const)(
	'%s, while the end of a question is being judged, does only that',
	async (what) => {
		const l = await ask(4);
		l.to.onHeard(words(l.pos, l.pos + 1), l.turn);
		l.last = () => l.to.onSettled!(l.turn, 999);
		void voice[what]();
		await following(2);
		await vi.advanceTimersByTimeAsync(4000);
		expect(voice.q).toBe(what === 'again' ? 0 : 1);
		expect(stage.made).toHaveLength(2);
	},
);

test('a question that was finished leads to the next after a moment, and the last one to the end list', async () => {
	const l = await ask(2);
	l.to.onHeard(words(l.pos, l.pos + 1), l.turn);
	l.to.onSettled!(l.turn, 999);
	await settle();
	expect([voice.tone, voice.q]).toEqual(['between', 0]);
	await vi.advanceTimersByTimeAsync(3000);
	await following(2);
	expect(voice.q).toBe(1);
	now().to.onSettled!(now().turn, 999);
	await settle();
	expect(voice.phase).toBe('done');
});

test('a pause between two questions goes on with the next', async () => {
	const l = await ask(3);
	l.to.onSettled!(l.turn, 999);
	await settle();
	await voice.pause();
	await vi.advanceTimersByTimeAsync(4000);
	expect([voice.phase, voice.q]).toEqual(['paused', 0]);
	voice.resume();
	await following(2);
	expect(voice.q).toBe(1);
});

test('Next question while a pause is still being judged goes to it, and ends nothing', async () => {
	const l = await ask(2);
	let judged = () => {};
	l.last = () =>
		new Promise<void>((ok) => {
			judged = () => {
				l.to.onSettled!(l.turn, 999);
				ok();
			};
		});
	void voice.pause();
	await settle();
	void voice.nextQuestion();
	judged();
	await following(2);
	await settle();
	expect([voice.phase, voice.q]).toEqual(['on', 1]);
});

test('what is said over the opening is not followed', async () => {
	await ask(1);
	expect(stage.pushed).toBe(0);
});

test('an opening that will not play shows the slips of the questions before it', async () => {
	const l = await ask(3);
	l.to.onHeard(words(l.pos, l.pos + 1), l.turn);
	l.last = () => l.to.onJudged([{ type: 'skip', i: l.pos + 1 }], l.turn);
	stage.qari = async () => 'error';
	await voice.nextQuestion();
	await settle();
	expect(voice.phase).toBe('done');
	expect(voice.slips).toHaveLength(1);
});

test('Listen paused before its recording has arrived begins that ayah again', async () => {
	voice.enter();
	voice.setAct('listen');
	voice.range = { unit: 'sura', from: 2, to: 2, a0: 58, a1: 60 };
	stage.qari = () => new Promise(() => {});
	voice.start();
	await voice.pause();
	expect(voice.phase).toBe('paused');
	voice.resume();
	expect([voice.phase, stage.said]).toEqual(['on', ['2:58', '2:58']]);
});

test('another unit names the chosen stretch, and going back to its own unit gives it back', () => {
	voice.enter();
	voice.useUnit('sura');
	voice.pickEnd('from', 2);
	voice.pickEnd('to', 2);
	voice.pickEnd('a0', 59);
	voice.pickEnd('a1', 60);
	voice.useUnit('page');
	expect(voice.range).toMatchObject({ unit: 'page', from: 9, to: 9 });
	voice.useUnit('hizb');
	voice.useUnit('sura');
	expect(voice.range).toEqual({ unit: 'sura', from: 2, to: 2, a0: 59, a1: 60 });
	voice.useUnit('juz');
	voice.pickEnd('from', 26);
	voice.useUnit('page');
	voice.useUnit('juz');
	expect(voice.range).toMatchObject({ from: 26, to: 26 });
});

test('listening waits for the last take of murājaʿah: the SDK has one open at a time', async () => {
	const { letGo } = await import('../../src/lib/hearing.ts');
	let judged = () => {};
	void letGo({ stop: () => new Promise<void>((ok) => (judged = ok)) } as unknown as Parameters<
		typeof letGo
	>[0]);
	voice.enter();
	voice.setAct('drill');
	voice.start();
	await settle();
	expect(stage.made).toHaveLength(0);
	judged();
	await following(1);
});

test('back leads from the mushaf to the end list, and from a sitting as Close does', async () => {
	const l = await recite(58, 60);
	slipIn(l);
	voice.stepOut();
	await vi.waitFor(() => expect(voice.phase).toBe('done'));
	expect(voice.slips).toHaveLength(1);
	await voice.inspect(voice.slips[0].slip);
	expect(voice.covering).toBe(false);
	voice.stepOut();
	expect(voice.covering).toBe(true);
	voice.stepOut();
	expect(voice.open).toBe(false);
});

/** recites a page of the plan in Voice mode, but for its last word: that is found only when the take is judged */
async function reciteDue() {
	planning.clear();
	planning.set(new Map([[604, 'firm']]), 30);
	voice.enter({ unit: 'page', from: 604, to: 604, a0: 1, a1: 1 });
	voice.start();
	await following(1);
	await settle();
	const l = now();
	const size = ayatOf(604).reduce((n, k) => n + ayahSize(k), 0);
	l.to.onHeard(words(0, size - 1), l.turn);
	l.last = () => l.to.onHeard(words(size - 1, size), l.turn);
}
const waiting = () => planning.waiting.map((x) => x.p);

test('a sitting that is left for home counts, with the last word that was still being judged, and nothing is asked', async () => {
	await reciteDue();
	voice.abandon();
	await settle();
	expect([waiting(), planning.asking]).toEqual([[604], false]);
});

test('so does one that is left from the end list, over the mushaf', async () => {
	await reciteDue();
	await voice.finish();
	expect(voice.phase).toBe('done');
	voice.abandon();
	expect([waiting(), planning.asking]).toEqual([[604], false]);
});

test('Close asks how it went, and leads back to the plan', async () => {
	await reciteDue();
	await voice.finish();
	await voice.leave();
	expect([waiting(), planning.asking, planning.back]).toEqual([[604], true, true]);
	planning.later();
});

test("a prompt that a call breaks off leaves it the reader's turn, and one broken off by the next prompt does not", async () => {
	await recite(58, 60);
	stage.qari = async () => 'stopped';
	await voice.prompt();
	expect(voice.tone).toBe('you');
	const said: ((how: string) => void)[] = [];
	stage.qari = () => new Promise((ok) => said.push(ok));
	const first = voice.prompt();
	const second = voice.prompt();
	said[0]('stopped');
	await first;
	expect(voice.tone).toBe('helps');
	said[1]('done');
	await second;
	expect(voice.tone).toBe('you');
});
