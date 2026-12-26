// When a reader who is not looking is told of a slip, and when not.
import { expect, test } from 'vitest';
import { CUES, type Cue, length, Pings, Quiet } from '../../src/lib/cues.ts';

const begin = () => {
	const heard: Cue[][] = [];
	return { heard, pings: new Pings((c) => heard.push(c)) };
};

test('a slip waits until the reader is quiet, and is told once', () => {
	const { heard, pings } = begin();
	pings.ask('skip', ['2:59/2']);
	pings.ask('swap', ['2:59/5', '2:59/6']);
	expect(heard).toEqual([]);
	pings.quiet();
	pings.quiet();
	expect(heard).toEqual([['skip', 'swap']]);
});

test('put right after it was told: one sound, at the next quiet', () => {
	const { heard, pings } = begin();
	pings.ask('swap', ['2:59/5', '2:59/6']);
	pings.quiet();
	pings.right(['2:59/5']);
	pings.right(['2:59/6']);
	expect(heard).toHaveLength(1);
	pings.quiet();
	pings.right(['2:59/5']);
	pings.quiet();
	expect(heard).toEqual([['swap'], ['right']]);
});

test('put right before it was told: nothing', () => {
	const { heard, pings } = begin();
	pings.ask('skip', ['2:59/2']);
	pings.right(['2:59/2']);
	pings.quiet();
	expect(heard).toEqual([]);
});

test('moving on by hand forgets', () => {
	const { heard, pings } = begin();
	pings.ask('skip', ['2:59/2']);
	pings.quiet();
	pings.ask('skip', ['2:59/3']);
	pings.forget();
	pings.right(['2:59/2']);
	pings.quiet();
	expect(heard).toEqual([['skip']]);
});

test('quiet is a breath, whatever the room and however loud the voice', () => {
	for (const [voice, room] of [
		[0.2, 0.01],
		[0.02, 0.002],
		[0.1, 0.0001],
	]) {
		const q = new Quiet();
		const hears = (rms: number, n: number) => Array.from({ length: n }, () => q.hears(rms));
		expect(hears(voice, 20)).not.toContain(true);
		expect(hears(room, 2), 'the gap in a letter').not.toContain(true);
		expect(hears(voice, 5)).not.toContain(true);
		expect(hears(room, 100).slice(3), 'ten seconds of thinking').not.toContain(false);
		expect(hears(voice, 1)).toEqual([false]);
	}
});

test('every cue is over within half a second or so', () => {
	expect(CUES.filter((c) => length(c) > 0.55)).toEqual([]);
});
