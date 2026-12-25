// The reading closest to what was heard when the reader stops inside an ayah: each word's waqf and starting forms.
import { expect, test } from 'vitest';
import { type Head, type ReferenceWord, reading } from '../../src/listen/feedback.ts';

const V = 38,
	BAR = 1;
/** what the model would give for these units, each heard over one frame with a blank after it */
function heard(units: number[]): Head {
	const frames = units.length * 2;
	const values = new Float32Array(frames * V).fill(-12);
	units.forEach((u, i) => {
		values[2 * i * V + u] = -0.01;
		values[(2 * i + 1) * V] = -0.01;
	});
	return { frames, classes: V, values };
}
const form = (start: string, end: string, units: number[]) => ({
	start,
	end,
	mode: end === 'waqf' ? 'sukun' : 'plain',
	units,
});
// two words: the first ends in a vowel that a stop takes off, the second opens with a letter only a fresh start says
const words: ReferenceWord[] = [
	{ units: [2, 31], forms: [form('ibtida', 'waqf', [2])] },
	{ units: [3, 33], forms: [form('ibtida', 'waqf', [4, 3])] },
];

test('read without a stop, the words keep their joined forms', () => {
	expect(reading(heard([2, 31, 3, 33]), words, [0])).toEqual({
		units: [2, 31, BAR, 3, 33],
		words: [0, 0, 0, 1, 1],
		stops: [],
	});
});

test('a stop that was made gives the words their forms at a stop', () => {
	expect(reading(heard([2, 4, 3]), words, [0])).toEqual({
		units: [2, BAR, 4, 3],
		words: [0, 0, 1, 1],
		stops: [0],
	});
});
