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
	mic: null as null | { lost(): void; tick(now: number): void; hears(rms: number, deaf: boolean): void },
	pushed: 0,
	/** the model is there already, and how often it was asked for ahead of time */
	loaded: true,
	load: async () => {},
	ahead: 0,
	played: [] as string[],
	correct: async (_: { k: string }[], _ready: () => boolean): Promise<string> => 'never',
}));
interface Fake {
	to: Listening;
	turn: number;
	pos: number;
	/** the word they are to go on from */
	from?: number;
	/** what the last take turns out to hold, once the listener is stopped */
	last: () => void | Promise<void>;
}
vi.mock('../../src/listen/listener.ts', () => ({
	Listener: class implements Fake {
		turn = 0;
		pos = 0;
		from?: number;
		last = () => {};
		rested = true;
		constructor(readonly to: Listening) {
			stage.made.push(this);
		}
		text(_: unknown, pos: number, turn: number, from?: number) {
			this.from = from;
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
	modelIsOpen: () => stage.loaded,
	openModel: () => stage.load(),
	openSession: () => ({}),
	voice: async () => ({ words: [], swaps: [], page: [] }),
	write: () => '',
}));
vi.mock('../../src/lib/microphone.ts', () => ({
	Microphone: class {
		rate = 16000;
		#early = 1;
		constructor(to: NonNullable<typeof stage.mic>) {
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
	correct: async (spans: { k: string }[], ready: () => boolean) => stage.correct(spans, ready),
	overheard: () => false,
	pauseVoice: () => false,
	playVoiceSura: (ayat: string[], n: number) => {
		stage.said.push(ayat[n]);
		return stage.qari(ayat[n]);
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
vi.mock('../../src/lib/cues.ts', () => ({
	play: (cues: string[]) => stage.played.push(...cues),
	rest() {},
	ringing: () => 0,
	wake() {},
}));
vi.mock('../../src/lib/home.ts', () => ({ layVoice() {}, liftVoice() {} }));
vi.mock('../../src/lib/listen.svelte.ts', () => ({ quiet() {}, ready: () => stage.ahead++ }));
vi.mock('../../src/lib/menu.svelte.ts', () => ({ dismiss() {} }));
vi.mock('../../src/lib/pager.ts', () => ({ fill: async () => {}, goPage() {}, redraw() {} }));
vi.mock('../../src/lib/paint.ts', () => ({ repaint: async () => {} }));
vi.mock('../../src/lib/surface.ts', () => ({ close() {} }));
vi.mock('../../src/lib/view.ts', () => ({ explain() {}, point() {} }));
vi.mock('../../src/lib/recordings.ts', () => ({ keepAhead: async () => {}, recording: async () => null }));
vi.stubGlobal('fetch', async (path: string) => new Response(readFileSync(`public${path}`)));

const { ayahSize, ayatOf, loadIndex, pageData } = await import('../../src/lib/data.ts');
await loadIndex();
const { voice } = await import('../../src/lib/voice.svelte.ts');
const { planning } = await import('../../src/lib/planning.svelte.ts');
const { weak } = await import('../../src/lib/weak.svelte.ts');
const { ui } = await import('../../src/lib/ui.svelte.ts');
const { prefs } = await import('../../src/lib/prefs.svelte.ts');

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
	Object.assign(stage, {
		loaded: true,
		load: async () => {},
		ahead: 0,
		played: [],
		correct: async () => 'never',
	});
	Object.assign(prefs, { repeat: false, cues: 'silent' });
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

test('a vowel in question is listed apart once the sitting is over, and marks no word as weak', async () => {
	const l = await recite(58, 60);
	slipIn(l);
	l.to.onSounds([{ k: '2:58', w: 0, cls: '', was: [], heard: [], t: '', units: [], at: 0 }]);
	await voice.finish();
	await settle();
	expect(voice.phase).toBe('done');
	expect(voice.slips.map((s) => slipId(s.slip))).toEqual(['2:58/2']);
	expect(voice.doubts.map((s) => slipId(s.slip))).toEqual(['2:58/0']);
	expect(voice.doubts[0].text).not.toBe('');
	expect(Object.keys(weak.marks)).toEqual(['2:58/2']);
});

test('the end list of murājaʿah: back from a word to it, a slip taken back leaves it, and closing ends the recitation', async () => {
	const { reciting } = await import('../../src/lib/reciting.ts');
	const { endListOf } = await import('../../src/lib/sitting.ts');
	const r = reciting.begin();
	r.reveal(['2:58']);
	r.doubted(
		'2:58',
		[0, 1].map((word) => ({ word, heard: null, was: ['', 'b', ''] as never })),
	);
	voice.lookBack((await endListOf(r, () => pageData(9)))!, false);
	expect([voice.covering, voice.phase, voice.ofMurajaah, voice.doubts.length]).toEqual([
		true,
		'done',
		true,
		2,
	]);
	await voice.inspect(voice.doubts[0].slip);
	expect(voice.covering).toBe(false);
	r.takeBack(voice.doubts[0].slip);
	voice.stepOut();
	expect([voice.covering, voice.doubts.length]).toEqual([true, 1]);
	expect(reciting.now).toBe(r);
	await voice.leave();
	expect([voice.open, reciting.now === r]).toEqual([false, false]);
	voice.enter();
	expect(voice.ofMurajaah).toBe(false);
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

test('what is said right after the tap is followed when the model is there already', async () => {
	await recite(58, 60);
	expect(stage.pushed).toBe(1);
});

test('while the model loads the reader is told to wait, and what they say then is not followed', async () => {
	let here = () => {};
	Object.assign(stage, { loaded: false, load: () => new Promise<void>((ok) => (here = ok)) });
	voice.enter();
	voice.setAct('drill');
	voice.range = { unit: 'sura', from: 2, to: 2, a0: 58, a1: 60 };
	voice.start();
	await settle();
	expect([voice.tone, stage.made.length]).toEqual(['loading', 0]);
	here();
	await following(1);
	await settle();
	expect([voice.tone, stage.pushed]).toEqual(['you', 0]);
});

test('the model is asked for once it will be needed, and not to listen to the qari', () => {
	voice.enter();
	voice.setAct('listen');
	stage.ahead = 0;
	voice.abandon();
	voice.enter();
	expect(stage.ahead).toBe(0);
	voice.setAct('drill');
	expect(stage.ahead).toBe(1);
	voice.abandon();
	voice.enter();
	expect(stage.ahead).toBe(2);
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

test('Listen paused before its recording has arrived begins there again', async () => {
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

// ---------------------------------------------------------------- a page is recited again after Prompt me
const wordsIn = (from: number, to: number) => {
	let n = 0;
	for (let a = from; a <= to; a++) n += ayahSize(`2:${a}`);
	return n;
};
await pageData(9); // the sizes of its ayat are known from then on
/** page 9 ends with 2:61 */
const PAGE = wordsIn(58, 61);
/** the reader comes to word `to` and stops there */
function reach(l: Fake, from: number, to: number) {
	l.to.onHeard(words(from, to), l.turn);
	l.to.onSettled!(l.turn, to);
}
const quiet = () => stage.mic!.hears(0, false);
const hush = () => Array.from({ length: 3 }, quiet);

test('a page with a prompt is recited again from its top, once however many there were, and then the reader goes on', async () => {
	prefs.repeat = true;
	const l = await recite(58, 63);
	reach(l, 0, 5);
	await voice.prompt();
	await voice.prompt();
	expect(voice.willRepeat).toBe(true);
	hush();
	expect(stage.played, 'not before its end').toEqual([]);
	reach(l, 5, PAGE + 3); // and on into the next page
	stage.mic!.hears(0.5, false);
	expect(voice.tone, 'not while they speak').toBe('you');
	hush();
	expect([voice.tone, voice.k, l.pos, stage.played]).toEqual(['repeats', '2:58', 0, ['again']]);
	expect(voice.willRepeat).toBe(false);
	reach(l, 0, PAGE);
	hush();
	expect([voice.tone, voice.k, stage.played]).toEqual(['you', '2:62', ['again']]);
	reach(l, PAGE, 999);
	await settle();
	expect(voice.phase).toBe('done');
});

test('the last page does not end the sitting before it is recited without a prompt', async () => {
	prefs.repeat = true;
	const l = await recite(60, 61);
	const all = wordsIn(60, 61);
	for (let i = 1; i <= 2; i++) {
		await voice.prompt();
		reach(l, 0, all);
		hush();
		await settle();
		expect([voice.phase, voice.k, stage.played.length]).toEqual(['on', '2:60', i]);
	}
	reach(l, 0, all);
	await settle();
	expect(voice.phase).toBe('done');
});

test('a pause at the end of such a page still leads back to its top', async () => {
	prefs.repeat = true;
	const l = await recite(58, 63);
	await voice.prompt();
	l.to.onHeard(words(0, PAGE), l.turn);
	l.last = () => l.to.onSettled!(l.turn, PAGE);
	await voice.pause();
	await settle();
	voice.resume();
	await following(2);
	await settle();
	hush();
	expect([voice.phase, voice.tone, voice.k]).toEqual(['on', 'repeats', '2:58']);
});

test('where noise hides that the reader is quiet, they are sent back after a while', async () => {
	prefs.repeat = true;
	const l = await recite(58, 63);
	await voice.prompt();
	reach(l, 0, PAGE);
	const noise = () => stage.mic!.hears(0.5, false);
	noise();
	expect(voice.tone).toBe('you');
	const at = performance.now();
	const clock = vi.spyOn(performance, 'now').mockReturnValue(at + 5000);
	noise();
	clock.mockRestore();
	expect(voice.tone).toBe('repeats');
});

test('nothing is recited again unless the reader wants it, nor in Ask me', async () => {
	const l = await recite(58, 61);
	await voice.prompt();
	expect(voice.willRepeat).toBe(false);
	reach(l, 0, PAGE);
	await settle();
	expect(voice.phase).toBe('done');
	voice.abandon();
	stage.made.length = 0;
	prefs.repeat = true;
	await ask(1);
	await voice.prompt();
	expect(voice.willRepeat).toBe(false);
});

test('a page with a prompt waits for the reader to say how it went only once it was recited without one', async () => {
	planning.clear();
	planning.set(new Map([[604, 'firm']]), 30);
	prefs.repeat = true;
	await pageData(604);
	const size = ayatOf(604).reduce((n, k) => n + ayahSize(k), 0);
	for (const clean of [false, true]) {
		stage.made.length = 0;
		voice.enter({ unit: 'page', from: 604, to: 604, a0: 1, a1: 1 });
		voice.start();
		await following(1);
		await settle();
		const l = now();
		await voice.prompt();
		reach(l, 0, size);
		if (clean) {
			hush();
			reach(l, 0, size);
			await settle();
			expect(voice.phase).toBe('done');
		}
		voice.abandon();
		await settle();
		expect(waiting()).toEqual(clean ? [604] : []);
	}
	expect(planning.waiting[0].misses.peeks, 'the prompt is still told of').toBe(1);
});

test('an ayah passed over: a sound even when sounds are off, and back to it; the sitting is not over before it is said', async () => {
	const l = await recite(58, 60);
	const [a, b, c] = ['2:58', '2:59', '2:60'].map(ayahSize);
	l.to.onHeard([...words(0, a), ...words(a + b, a + b + c)], l.turn);
	const before = l.turn;
	l.to.onJudged([{ type: 'skip', i: a, n: b }], l.turn);
	l.to.onSettled!(before, 999);
	await settle();
	expect([voice.phase, voice.k, stage.played.at(-1)]).toEqual(['on', '2:59', 'passed']);
	expect([l.pos, l.from]).toEqual([a, a]);
	l.to.onHeard(words(a, a + b), l.turn);
	l.to.onSettled!(l.turn, a + b);
	await settle();
	expect(voice.phase).toBe('done');
});

test('the qari says how it begins, and they may go on after him', async () => {
	prefs.cues = 'reciter';
	const said: unknown[] = [];
	stage.correct = async (spans, ready) => {
		if (!ready()) return 'later';
		said.push(...spans);
		return 'told';
	};
	const l = await recite(58, 60);
	const [a, b, c] = ['2:58', '2:59', '2:60'].map(ayahSize);
	l.to.onHeard([...words(0, a), ...words(a + b, a + b + c)], l.turn);
	l.to.onJudged([{ type: 'skip', i: a, n: b }], l.turn);
	stage.mic!.hears(0.2, false);
	for (let i = 0; i < 5; i++) stage.mic!.hears(0.001, false);
	await settle();
	expect(said).toEqual([{ k: '2:59', from: 0, to: 2 }]);
	expect([l.pos, l.from]).toEqual([a, a + 3]);
});

test('what was missed in the last ayah is corrected before the sitting is over, and Back then goes on', async () => {
	prefs.cues = 'reciter';
	let told = (_: string) => {};
	stage.correct = () => new Promise<string>((ok) => (told = ok));
	const end = async () => {
		const l = await recite(58, 58);
		l.to.onHeard([...words(0, 2), ...words(3, 24)], l.turn);
		l.to.onJudged([{ type: 'skip', i: 2 }], l.turn);
		l.to.onSettled!(l.turn, 999);
		await vi.advanceTimersByTimeAsync(500);
		expect(voice.phase, 'he is speaking').toBe('on');
	};
	await end();
	told('told');
	await settle();
	expect([voice.phase, stage.played.includes('skip')]).toEqual(['done', true]);
	stage.made.length = 0;
	await end();
	voice.back();
	told('told');
	await settle();
	expect(voice.phase).toBe('on');
});
