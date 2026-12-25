// The vowel check's queue, with a made-up model: what is shown of an answer, and what a slow or a failing device does.
import { expect, test, vi } from 'vitest';
import type { Take } from '../../src/listen/messages.ts';
import { type Compare, type Model, Queue } from '../../src/listen/queue.ts';

const take = (seconds = 2, words = 3): Take => ({
	k: '2:1',
	words,
	stops: [],
	pcm: new Float32Array(seconds * 16000),
});
const site = (word: number, cls: string) => ({ word, was: [31], heard: [32], cls });

function begin({ frames = 1000, compare }: { frames?: number; compare?: Compare } = {}) {
	let time = 0;
	const reads: number[] = [];
	const model: Model = {
		calibration: { text: '{}' },
		reference: {
			fetch: async () => {},
			words: async () => [0, 1, 2].map(() => ({ units: [], forms: [] })),
			units: async () => ({ units: [], words: [] }),
		},
		tokens: { name: String },
		defaultContext: 'c',
		listen: async ({ from }) => {
			reads.push(from.length);
			return {
				chunks: (async function* () {})(),
				finish: async () => ({ get: () => ({ frames, classes: 38, values: new Float32Array(0) }) }),
				reportRecited: () => {},
			};
		},
	};
	/** how long the next comparison takes, in ms */
	const clock = { cost: 100 };
	const slow = vi.fn();
	const queue = new Queue(
		() => model,
		async (m) => {
			time += clock.cost;
			return compare ? compare(m) : [site(1, 'vowel_sub'), site(2, 'letter_sub')];
		},
		slow,
		() => time,
	);
	return { queue, clock, slow, reads };
}

test('only a changed vowel is shown, written as a sign', async () => {
	const { queue } = begin();
	expect(await queue.check(take())).toEqual([{ word: 1, was: '\u064e', heard: '\u0650' }]);
	expect(queue.checked).toBe(1);
});

test('nothing is judged when the words do not match or the take ended early', async () => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	const a = begin();
	expect(await a.queue.check(take(2, 4))).toEqual([]);
	const b = begin({ frames: 10 });
	expect(await b.queue.check(take(2))).toEqual([]);
	expect([a.queue.checked, b.queue.checked]).toEqual([0, 0]);
	vi.restoreAllMocks();
});

test('a failure does not stop the next ayah', async () => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	let fail = true;
	const { queue } = begin({
		compare: async () => {
			if (fail) throw Error('worker');
			return [];
		},
	});
	expect(await queue.check(take())).toEqual([]);
	fail = false;
	await queue.check(take());
	expect(queue.checked).toBe(1);
	vi.restoreAllMocks();
});

test('slower than the recitation twice in a row, and the device is slow', async () => {
	const { queue, clock, slow } = begin();
	clock.cost = 3000;
	await queue.check(take());
	clock.cost = 100;
	await queue.check(take()); // caught up: the count starts again
	clock.cost = 3000;
	await queue.check(take());
	expect(slow).not.toHaveBeenCalled();
	await queue.check(take());
	expect(slow).toHaveBeenCalledOnce();
});

test('when too many wait, the oldest is dropped', async () => {
	const { queue, reads } = begin();
	const answers = await Promise.all([1, 2, 3, 4].map((s) => queue.check(take(s))));
	expect(answers.map((x) => x.length)).toEqual([1, 0, 1, 1]);
	expect(reads).toEqual([1, 3, 4].map((s) => s * 16000));
});

test('leaving drops what still waits', async () => {
	const { queue, reads } = begin();
	const both = [queue.check(take(1)), queue.check(take(2))];
	queue.rest();
	expect((await Promise.all(both)).map((x) => x.length)).toEqual([1, 0]);
	expect(reads).toEqual([16000]);
});
