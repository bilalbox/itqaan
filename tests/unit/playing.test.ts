// One <audio> plays everything: what was broken off ends late, and must leave alone what plays by then.
import { beforeEach, expect, test, vi } from 'vitest';

vi.mock('../../src/lib/recordings.ts', () => ({
	keepAhead: async () => {},
	keepNoMore() {},
	recording: async (_: string, k: string) => new Blob([k]),
	said: async () => ({
		blob: new Blob(),
		begins: 0,
		ends: Infinity,
		basmala: null,
		at: (t: number) => t / 100,
		word: (t: number) => t * 100,
	}),
}));
vi.mock('../../src/lib/data.ts', () => ({
	pageOfAyah: () => 1,
	recent: () => async () => {},
	timesOf: async () => ({ '2:1': [0, 100, 100, 200], '2:2': [0, 100, 100, 200] }),
}));
/** a sura whose ayat begin after 5, 10 and 15 s */
vi.mock('../../src/lib/surahs.svelte.ts', async (whole) => ({
	...(await whole<typeof import('../../src/lib/surahs.svelte.ts')>()),
	wholeSuras: () => true,
	keepSura: async () => {},
	sura: async (_: string, s: number) => ({
		blob: new Blob([`${s}`]),
		starts: [500, 1000, 1500],
		speed: () => 1,
		words: {},
	}),
}));
vi.mock('../../src/lib/listen.svelte.ts', () => ({ quiet() {} }));
vi.mock('../../src/lib/notes.svelte.ts', () => ({ notes: {} }));
vi.mock('../../src/lib/pager.ts', () => ({}));

class FakeAudio extends EventTarget {
	src = '';
	paused = true;
	duration = 20;
	ended = false;
	currentTime = 0;
	playbackRate = 1;
	error = null;
	async play() {
		this.paused = false;
	}
	pause() {
		this.paused = true; // as when the next src is set at once: its event is never sent
	}
	tell(event: string) {
		this.dispatchEvent(new Event(event));
	}
}
let audio: FakeAudio;
let frames: (() => void)[] = [];
/** the browser draws a frame */
const frame = () => {
	for (const f of frames.splice(0)) f();
};
vi.stubGlobal(
	'Audio',
	class extends FakeAudio {
		constructor() {
			super();
			audio = this;
		}
	},
);
vi.stubGlobal('document', { hidden: false });
vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
vi.stubGlobal('cancelAnimationFrame', () => {
	frames = [];
});
const { overheard, pauseVoice, playVoiceAyah, playVoiceSura, resumeVoice, playVoiceSegment, stop } =
	await import('../../src/lib/qari.svelte.ts');

const loaded = async () => {
	await vi.waitFor(() => expect(audio.src).toMatch(/^blob:/));
	audio.tell('loadedmetadata');
	await Promise.resolve();
	await Promise.resolve();
};
beforeEach(() => {
	if (audio) audio.currentTime = 0;
	stop();
	frames = [];
});

test('a recitation begun over another plays, whenever the other notices that it is over', async () => {
	const first = playVoiceSegment({ k: '2:1', from: 0, to: 1 });
	await loaded();
	expect(frames, 'it is being looked at').toHaveLength(1);
	const second = playVoiceSegment({ k: '2:2', from: 0, to: 1 });
	await vi.waitFor(() => expect(audio.src).toMatch(/^blob:/));
	audio.paused = true;
	frame(); // the first notices only now
	expect(await first).toBe('stopped');
	await loaded();
	expect(audio.paused).toBe(false);
	expect(overheard()).toBe(true);
	audio.tell('ended');
	expect(await second).toBe('done');
});

test('the same in Listen', async () => {
	const first = playVoiceAyah('2:1');
	await loaded();
	const second = playVoiceAyah('2:2');
	await vi.waitFor(() => expect(audio.src).toMatch(/^blob:/));
	audio.paused = true;
	await loaded();
	expect(await first).toBe('stopped');
	expect(audio.paused).toBe(false);
	audio.tell('ended');
	expect(await second).toBe('done');
});

test('a recording that cannot be played ends, and is said to have failed', async () => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	const it = playVoiceSegment({ k: '2:1', from: 0, to: 1 });
	await vi.waitFor(() => expect(audio.src).toMatch(/^blob:/));
	audio.tell('error');
	expect(await it).toBe('error');
	stop();
});

test('a stretch in Listen is one recording, told of ayah by ayah, and ends with its last ayah', async () => {
	const at: number[] = [];
	const it = playVoiceSura(['112:4', '113:2', '113:3', '114:1'], 1, (n) => at.push(n));
	await loaded();
	expect(audio.currentTime, 'it begins with the ayah').toBe(10);
	audio.currentTime = 14.9;
	frame();
	expect(at).toEqual([]);
	audio.currentTime = 15;
	frame();
	expect(at).toEqual([2]);
	expect(audio.paused).toBe(false);
	audio.tell('ended');
	expect(await it).toBe('done');
});

test('it stops before an ayah that was not asked for, and goes on after a pause from where it was', async () => {
	const it = playVoiceSura(['113:1', '113:2'], 0, () => {});
	await loaded();
	expect(audio.currentTime, 'the basmala is heard before the first').toBe(0);
	audio.currentTime = 12;
	frame();
	expect(pauseVoice()).toBe(true);
	audio.tell('pause');
	expect(await it).toBe('paused');
	const again = resumeVoice();
	expect([audio.paused, audio.currentTime]).toEqual([false, 12]);
	audio.currentTime = 15.01;
	frame();
	expect(await again).toBe('done');
	expect(audio.paused).toBe(true);
});
