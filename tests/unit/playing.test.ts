// One <audio> plays everything: what was broken off ends late, and must leave alone what plays by then.
import { beforeEach, expect, test, vi } from 'vitest';

vi.mock('../../src/lib/recordings.ts', () => ({
	keepAhead: async () => {},
	keepNoMore() {},
	recording: async (_: string, k: string) => new Blob([k]),
}));
vi.mock('../../src/lib/data.ts', () => ({
	pageOfAyah: () => 1,
	timesOf: async () => ({ '2:1': [0, 100, 100, 200], '2:2': [0, 100, 100, 200] }),
}));
vi.mock('../../src/lib/listen.svelte.ts', () => ({ quiet() {} }));
vi.mock('../../src/lib/notes.svelte.ts', () => ({ notes: {} }));
vi.mock('../../src/lib/pager.ts', () => ({}));

class FakeAudio extends EventTarget {
	src = '';
	paused = true;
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
const { overheard, playVoiceAyah, playVoiceSegment, stop } = await import('../../src/lib/qari.svelte.ts');

const loaded = async () => {
	await vi.waitFor(() => expect(audio.src).toMatch(/^blob:/));
	audio.tell('loadedmetadata');
	await Promise.resolve();
	await Promise.resolve();
};
beforeEach(() => {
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
