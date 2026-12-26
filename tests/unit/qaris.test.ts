import { expect, test } from 'vitest';
import { fileOf, leadIn, opens, wordAt } from '../../src/lib/qaris.ts';

test('the word being said is the last one begun, through the pauses too', () => {
	const times = [20, 50, 70, 120, 300, 340];
	expect([0, 20, 60, 70, 299, 300, 9999].map((at) => wordAt(times, at))).toEqual([-1, 0, 0, 1, 1, 2, 2]);
	expect(wordAt([], 10)).toBe(-1);
});
test('an ayah has its own recording, and a sura opens with the basmala where it should', () => {
	expect(fileOf('akhdar', '2:58')).toBe('https://everyayah.com/data/Ibrahim_Akhdar_32kbps/002058.mp3');
	expect(fileOf('husary', '114:6')).toBe('https://everyayah.com/data/Husary_64kbps/114006.mp3');
	expect(['1:1', '2:1', '9:1', '10:1', '10:11'].map(opens)).toEqual([false, true, false, true, false]);
});

test('a missed word is led into from the waqf before it, if that is near', () => {
	const from = (text: string, i: number) => leadIn(text.split(' '), i);
	expect(from('a b c d e f g h', 6), 'no waqf: three words').toBe(3);
	expect(from('a bۖ c d e f g h', 6), 'after a waqf').toBe(2);
	expect(from('aۖ b c d e f g h', 7), 'one too far back').toBe(4);
	expect(from('a b c d e fۚ g h', 6), 'right after a waqf, some words before it').toBe(3);
	expect(from('a b cۖ d eۚ f g h', 7), 'the nearest of two').toBe(5);
	expect(from('a b c d eۙ f g h', 7), 'not where stopping is forbidden').toBe(4);
	expect(
		[0, 1, 2, 4, 5].map((i) => from('a b c d e f g h', i)),
		'near the start, from the start',
	).toEqual([0, 0, 0, 0, 0]);
});
