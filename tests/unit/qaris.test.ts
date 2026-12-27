import { expect, test } from 'vitest';
import { fileOf, leadIn, openingEnd, opens, phrases, wordAt } from '../../src/lib/qaris.ts';

test('the word being said is the last one begun, through the pauses too', () => {
	const times = [20, 50, 70, 120, 300, 340];
	expect([0, 20, 60, 70, 299, 300, 9999].map((at) => wordAt(times, at))).toEqual([-1, 0, 0, 1, 1, 2, 2]);
	expect(wordAt([], 10)).toBe(-1);
});
test('an ayah has its own recording, and a sura opens with the basmala where it should', () => {
	expect(fileOf('akhdar', '2:58')).toBe('https://everyayah.com/data/Ibrahim_Akhdar_32kbps/002058.mp3');
	expect(fileOf('husary', '114:6')).toBe('https://everyayah.com/data/Husary_64kbps/114006.mp3');
	expect(fileOf('hudhaify', '4:31')).toBe('https://everyayah.com/data/Hudhaify_64kbps/004031.mp3');
	expect(fileOf('shuraim', '4:30')).toBe('https://everyayah.com/data/Saood_ash-Shuraym_64kbps/004030.mp3');
	expect(['1:1', '2:1', '9:1', '10:1', '10:11'].map(opens)).toEqual([false, true, false, true, false]);
});

test('the one ayah of al-Shuraim that the usual host does not have comes from its other name', () => {
	expect(fileOf('shuraim', '4:31')).toBe(
		'https://www.everyayah.com/data/Saood_ash-Shuraym_64kbps/004031.mp3',
	);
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
test('slips near each other are one phrase, and others are led into apart', () => {
	const words = Array.from({ length: 30 }, () => 'a');
	const at = (...x: [number, number][]) =>
		phrases(
			x.map(([from, to]) => ({ k: '2:1', from, to })),
			words,
		).map((s) => [s.from, s.to]);
	expect(at([10, 10])).toEqual([[7, 10]]);
	expect(at([10, 10], [12, 13])).toEqual([[7, 13]]);
	expect(at([10, 10], [14, 14]), 'one goes on where the other ends').toEqual([[7, 14]]);
	expect(at([10, 10], [20, 21])).toEqual([
		[7, 10],
		[17, 21],
	]);
});

test('an Ask me opening runs through the first stopping sign at or after the fourth word, or the whole ayah', () => {
	const end = (text: string) => openingEnd(text.split(' '));
	expect(end('a b c dۖ e f g'), 'stopping sign on the fourth word').toBe(3);
	expect(end('a bۖ c d eۚ f g'), 'ignores stopping signs before the fourth word').toBe(4);
	expect(end('a b c dۙ e fۖ g'), 'ignores forbidden stop sign').toBe(5);
	expect(end('a b c d e f'), 'no stopping sign: whole ayah').toBe(5);
	expect(end('a b'), 'short ayah: whole ayah').toBe(1);
});
