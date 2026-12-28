// When a reciter who is not looking is told of a possible slip, by what, and when not. The listening around it is in
// listener.test.ts, and with the real model in tests/e2e.
import { expect, test } from 'vitest';
import type { Cue } from '../../src/lib/cues.ts';
import { Notices, type Telling } from '../../src/lib/notices.ts';
import type { Cues } from '../../src/lib/prefs.svelte.ts';
import type { Span } from '../../src/lib/qaris.ts';
import type { WordSlip } from '../../src/lib/recitation.ts';

const VOICE = 0.2;
const ROOM = 0.01;
const span = (k: string, from: number, to = from): Span => ({ k, from, to });
/** a possible slip over these words of an ayah, in a row */
function over(about: WordSlip['about'], words: string[]): WordSlip {
	const at = words.map((x) => Number(x.split('/')[1]));
	return { k: words[0].split('/')[0], from: Math.min(...at), to: Math.max(...at), about };
}
/** lets what was promised happen */
const settle = () => new Promise<void>((r) => setTimeout(r));

function begin(wants: Cues = 'reciter') {
	const log = { pings: [] as Cue[][], corrected: [] as Span[][], recalled: [] as Span[][], silenced: 0 };
	const now = {
		wants,
		rested: true,
		/** put right, or taken back */
		settled: new Set<string>(),
		how: 'told' as 'told' | 'never',
		/** held back until it is called */
		rung: null as (() => void) | null,
		playing: null as (() => void) | null,
		slow: { pings: false, qari: false },
	};
	const to: Telling = {
		wants: () => now.wants,
		ping: (cues) => log.pings.push(cues),
		afterPings: () =>
			new Promise((r) => {
				if (now.slow.pings) now.rung = r;
				else r();
			}),
		correct: async (spans, ready) => {
			if (now.how === 'never') return 'never';
			if (!ready()) return 'later';
			log.corrected.push(spans);
			if (now.slow.qari)
				await new Promise<void>((r) => {
					now.playing = r;
				});
			return 'told';
		},
		silence: () => {
			log.silenced++;
			now.playing?.();
		},
		rested: () => now.rested,
		inQuestion: (k, w) => !now.settled.has(`${k}/${w}`),
		corrected: (spans) => log.recalled.push(spans),
	};
	const notices = new Notices(to);
	notices.begin();
	return {
		log,
		now,
		notices,
		slip: (about: 'skip' | 'swap', ...words: string[]) =>
			notices.heard({ asked: [over(about, words)], right: [] }),
		right: (...words: string[]) => notices.heard({ asked: [], right: words }),
		voice: () => notices.hears(VOICE, false),
		/** half a second of quiet after a voice */
		async quiet() {
			notices.hears(VOICE, false);
			for (let i = 0; i < 5; i++) notices.hears(ROOM, false);
			await settle();
		},
	};
}

// ---------------------------------------------------------------- pings
test('a slip waits until the reciter is quiet, and is told once', async () => {
	const { log, slip, voice, quiet } = begin('pings');
	voice();
	slip('skip', '2:59/2');
	slip('swap', '2:59/5', '2:59/6');
	voice();
	expect(log.pings).toEqual([]);
	await quiet();
	await quiet();
	expect(log.pings).toEqual([['skip', 'swap']]);
});
test('put right after it was told: one sound, at the next quiet', async () => {
	const { log, slip, right, quiet } = begin('pings');
	slip('swap', '2:59/5', '2:59/6');
	await quiet();
	right('2:59/5');
	right('2:59/6');
	expect(log.pings).toHaveLength(1);
	await quiet();
	right('2:59/5');
	await quiet();
	expect(log.pings).toEqual([['swap'], ['right']]);
});
test('put right before it was told: nothing', async () => {
	const { log, slip, right, quiet } = begin('pings');
	slip('skip', '2:59/2');
	right('2:59/2');
	await quiet();
	expect(log.pings).toEqual([]);
});
test('moving on by hand forgets what was to be pinged about', async () => {
	const { log, notices, slip, right, quiet } = begin('pings');
	slip('skip', '2:59/2');
	await quiet();
	slip('skip', '2:59/3');
	notices.moved();
	right('2:59/2');
	await quiet();
	expect(log.pings).toEqual([['skip']]);
});
test('quiet is a breath, whatever the room and however loud the voice', () => {
	for (const [voice, room] of [
		[0.2, 0.01],
		[0.02, 0.002],
		[0.1, 0.0001],
	]) {
		const { log, notices, slip } = begin('pings');
		/** is a slip told of in this block? */
		const told = (rms: number) => {
			const n = log.pings.length;
			slip('skip', '2:59/2');
			notices.hears(rms, false);
			return log.pings.length > n;
		};
		const hears = (rms: number, n: number) => Array.from({ length: n }, () => told(rms));
		expect(hears(voice, 20)).not.toContain(true);
		expect(hears(room, 2), 'the gap in a letter').not.toContain(true);
		expect(hears(voice, 5)).not.toContain(true);
		expect(hears(room, 100).slice(3), 'ten seconds of thinking').not.toContain(false);
		expect(hears(voice, 1)).toEqual([false]);
	}
});
test('while the qari is heard they are not taken to be quiet', () => {
	const { log, notices, slip } = begin('pings');
	slip('skip', '2:59/2');
	for (let i = 0; i < 9; i++) notices.hears(0, true);
	expect(log.pings).toEqual([]);
	notices.hears(0, false);
	expect(log.pings).toEqual([['skip']]);
});
test('once listening is over, the last slip is pinged about at once and never corrected', async () => {
	const { log, notices, slip } = begin();
	notices.over();
	notices.at('2:59');
	slip('skip', '2:59/2');
	await settle();
	expect(log.pings).toEqual([['skip']]);
	expect(log.corrected).toEqual([]);
});

// ---------------------------------------------------------------- corrections
test('corrected at the end of the ayah, oldest first, and each once', async () => {
	const { log, notices, slip, quiet } = begin();
	slip('skip', '2:60/3');
	slip('swap', '2:59/7', '2:59/8');
	slip('skip', '2:59/2');
	await quiet();
	expect(log.corrected, 'not inside an ayah').toEqual([]);
	notices.at('2:59');
	await quiet();
	expect(log.corrected).toEqual([[span('2:59', 2), span('2:59', 7, 8)]]);
	expect(log.recalled, 'they may say them again').toEqual(log.corrected);
	notices.at('2:59');
	await quiet();
	expect(log.corrected).toHaveLength(1);
	notices.at('2:60');
	await quiet();
	expect(log.corrected[1]).toEqual([span('2:60', 3)]);
});
test('not before all that was said is judged', async () => {
	const { log, now, notices, slip, quiet } = begin();
	now.rested = false;
	slip('skip', '2:59/2');
	notices.at('2:59');
	await quiet();
	expect(log.corrected).toEqual([]);
	now.rested = true;
	await quiet();
	expect(log.corrected).toHaveLength(1);
});
test('not what was put right or taken back meanwhile', async () => {
	const { log, now, notices, slip, quiet } = begin();
	slip('skip', '2:59/2');
	slip('skip', '2:59/5');
	now.settled.add('2:59/2');
	notices.at('2:59');
	await quiet();
	expect(log.corrected).toEqual([[span('2:59', 5)]]);
	now.settled.clear();
	notices.at('2:59');
	await quiet();
	expect(log.corrected).toHaveLength(1);
});
test('whoever has gone on is corrected at the end of the next ayah', async () => {
	const { log, now, notices, slip, voice, quiet } = begin();
	now.slow.pings = true;
	slip('skip', '2:59/2');
	notices.at('2:59');
	await quiet();
	voice();
	notices.at(null);
	now.rung!();
	await settle();
	expect(log.corrected).toEqual([]);
	now.slow.pings = false;
	slip('skip', '2:60/1');
	notices.at('2:60');
	await quiet();
	expect(log.corrected).toEqual([[span('2:59', 2), span('2:60', 1)]]);
});
test('moving on by hand forgets a correction, also one about to begin', async () => {
	const { log, now, notices, slip, quiet } = begin();
	slip('skip', '2:59/2');
	notices.moved();
	notices.at('2:59');
	await quiet();
	expect(log.corrected).toEqual([]);

	now.slow.pings = true;
	slip('skip', '2:59/4');
	notices.at('2:59');
	await quiet();
	notices.moved();
	now.rung!();
	await settle();
	now.slow.pings = false;
	notices.at('2:60');
	await quiet();
	expect(log.corrected).toEqual([]);
});
test('moving on by hand stops a correction, and it is not said again', async () => {
	const { log, now, notices, slip, quiet } = begin();
	now.slow.qari = true;
	slip('skip', '2:59/2');
	notices.at('2:59');
	await quiet();
	expect(log.silenced).toBe(0);
	notices.moved();
	await settle();
	expect(log.silenced).toBe(1);
	expect(log.recalled).toEqual([]);
	notices.at('2:60');
	await quiet();
	expect(log.corrected).toHaveLength(1);
});
test('what cannot be corrected is let go: the ping has to do', async () => {
	const { log, now, notices, slip, quiet } = begin();
	now.how = 'never';
	slip('skip', '2:59/2');
	notices.at('2:59');
	await quiet();
	now.how = 'told';
	notices.at('2:60');
	await quiet();
	expect(log.pings).toEqual([['skip']]);
	expect(log.corrected).toEqual([]);
});

// ---------------------------------------------------------------- the setting, changed while listening
test('a change of what is wanted counts for slips heard from then on', async () => {
	const { log, now, notices, slip, right, quiet } = begin('pings');
	slip('skip', '2:59/2');
	await quiet();
	now.wants = 'reciter';
	slip('skip', '2:59/5');
	notices.at('2:59');
	await quiet();
	expect(log.corrected, 'not what was only pinged about').toEqual([[span('2:59', 5)]]);

	slip('skip', '2:60/1');
	now.wants = 'silent';
	await quiet();
	slip('skip', '2:60/2');
	await quiet();
	expect(log.pings).toHaveLength(2);
	now.wants = 'reciter';
	right('2:60/2');
	notices.at('2:60');
	await quiet();
	expect(log.pings, 'nor put right what was never told of').toHaveLength(2);
	expect(log.corrected).toHaveLength(1);
});
