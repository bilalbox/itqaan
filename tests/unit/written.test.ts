// A sound that was not as the ayah has it, shown in its word. The units are those of Quran Lab's reference for these words.
import { expect, test } from 'vitest';
import { written } from '../../src/listen/written.ts';

const show = (word: string, units: number[], at: number, heard: number[]) => {
	const x = written(word, units, at, heard);
	// a shadda and a vowel may be stored in either order
	return x && [x.was.join('|').normalize(), x.heard?.join('|').normalize() ?? null];
};

test.each([
	['another vowel', 'تَسۡجُدَ', [4, 31, 13, 6, 33, 9, 31], 3, [6, 32], 'تَسۡ|جُ|دَ', 'تَسۡ|جِ|دَ'],
	['a hamza takes its seat', 'أَن', [2, 31, 30], 0, [2, 32], '|أَ|ن', '|إِ|ن'],
	[
		'a long vowel on the letter already there',
		'أَيۡمَٰنِهِمۡ',
		[2, 31, 29, 25, 34, 26, 32, 27, 32, 25],
		0,
		[2, 35],
		'|أَ|يۡمَٰنِهِمۡ',
		'|إِي|مَٰنِهِمۡ',
	],
	['a long vowel cut out', 'قَالَ', [22, 34, 24, 31], 0, [22, 32], '|قَا|لَ', '|قِ|لَ'],
	['and put in, where an n is not said', 'مِّن', [25, 32], 0, [25, 36], '|مِّ|ن', '|مُّو|ن'],
	['no vowel', 'قَالَ', [22, 34, 24, 31], 2, [24], 'قَا|لَ|', 'قَا|لۡ|'],
	['a shadda stays, and a waqf goes', 'رَّبِّهِمۡۖ', [11, 31, 3, 32, 27, 32, 25], 2, [3, 33], 'رَّ|بِّ|هِمۡ', 'رَّ|بُّ|هِمۡ'],
	['a small letter', 'بِهِۦ', [3, 32, 27, 35], 2, [27, 33], 'بِ|هِۦ|', 'بِ|هُ|'],
	['tanwin', 'هُدٗى', [27, 33, 9, 31], 2, [9, 33], 'هُ|دٗ|ى', 'هُ|دٞ|'],
	['tanwin before a b', 'عَلِيمُۢ', [19, 31, 24, 35, 25, 33, 25], 4, [25, 32], 'عَلِي|مُۢ|', 'عَلِي|مِۭ|'],
	['stopped on', 'هُوَ', [27, 36], 0, [27, 32], '|هُ|وَ', '|هِ|وَ'],
	['a madda', 'ٱلۡأٓخِرَةِ', [24, 2, 34, 8, 32, 11, 31, 4, 32], 1, [2, 32], 'ٱلۡ|أٓ|خِرَةِ', 'ٱلۡ|إِ|خِرَةِ'],
])('%s: %s', (_, word, units, at, heard, was, now) => {
	expect(show(word, units, at, heard)).toEqual([was.normalize(), now.normalize()]);
});
test('a letter that was not heard is pointed out in its word', () => {
	expect(show('مِنۡ', [25, 32, 26], 2, [])).toEqual(['مِ|نۡ|', null]);
});
test('no guess where the two do not match', () => {
	expect(show('الٓمٓ', [2, 31, 24, 32, 21, 24, 34, 25, 35, 25], 2, [24, 31]), 'letter names').toBeNull();
	expect(show('أَن', [3, 31, 30], 0, [3, 32]), 'another word').toBeNull();
	expect(
		show('ٱلۡحَمۡدُ', [2, 31, 24, 7, 31, 25, 9, 33], 0, [2, 32]),
		'an alif that is not written with a vowel',
	).toBeNull();
	expect(show('أَحَدٌ', [2, 31, 7, 31, 9, 33, 26], 6, []), 'the n of a tanwin has no letter').toBeNull();
});
