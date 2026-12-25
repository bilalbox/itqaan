// SPDX-License-Identifier: LicenseRef-NPL-1.3 (LICENSES/NPL-1.3.txt): it builds on feedback.ts, which follows Quran Lab's documentation.
// This app's own additions to the engine, on made-up model outputs: a word beside a look-alike that the follower did not hear.
import { expect, test } from 'vitest';
import type { Calibration, Head } from '../../src/listen/feedback.ts';
import type { Heard, Word } from '../../src/listen/follower.ts';
import { judge } from '../../src/listen/judge.ts';
import vectors from '../fixtures/engine-vectors-v4.0.0.json';

const V = 38;
const calibration = JSON.parse(vectors.calibration) as Calibration;
const context = Object.keys(calibration.contexts)[0];

/** what the model would give for these units, each heard over two frames with a blank after */
function head(units: number[]): Head {
	const frames = units.length * 3;
	const values = new Float32Array(frames * V).fill(-12);
	for (let t = 0; t < frames; t++) values[t * V + (t % 3 === 2 ? 0 : units[Math.floor(t / 3)])] = -0.01;
	return { frames, classes: V, values };
}
const word = (units: number[]): Word => ({
	say: { mid: units, end: units, start: units, alone: units },
	a: false,
});
const words = [word([2, 31, 3]), word([4, 32, 5]), word([6, 33, 7]), word([8, 31, 9])];
const alt = [10, 32, 11];
/** the follower heard words 0 and 3, and another wording in place of word 2 */
const heard: Heard[] = [
	{ type: 'word', i: 0, t0: 0, t1: 9, units: words[0].say.mid },
	{ type: 'swap', i: 2, n: 1, swap: 0, alt: 0, t0: 18, t1: 27, units: alt },
	{ type: 'word', i: 3, t0: 27, t1: 36, units: words[3].say.mid },
];
const swaps = [{ i: 2, n: 1, alts: [{ text: 'x', say: [word(alt).say] }] }];
const slips = (audio: number[][]) => {
	const h = head(audio.flat());
	return judge({
		heads: { log_probs: h, inter1_log_probs: h },
		heard,
		words,
		swaps,
		calibration,
		context,
		show: [],
	});
};
const [w0, w1, , w3] = words.map((w) => w.say.mid);

test('a word said before a look-alike wording is not called left out', () => {
	expect(slips([w0, w1, alt, w3]).filter((s) => s.type === 'skip')).toEqual([]);
});

test('a word left out before a look-alike wording is still found', () => {
	expect(slips([w0, alt, w3])).toContainEqual({ type: 'skip', i: 1 });
});
