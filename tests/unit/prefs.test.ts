import { expect, test } from 'vitest';
import { readPrefs } from '../../src/lib/prefs.svelte.ts';

test('whoever had the vowel check on has listened before', () => {
	expect(readPrefs('{"vowels":true}').listened).toBe(true);
	expect(readPrefs('{"vowels":false}').listened).toBe(false);
});

test('a language is kept if it is one of ours', () => {
	expect(readPrefs('{"lang":"id"}').lang).toBe('id');
	expect(readPrefs('{"lang":"fr"}').lang).toBe('ar');
});

test('the first visit begins at home, and later ones where the last ended', () => {
	expect(readPrefs(null).home).toBe(true);
	expect(readPrefs('{"page":9}').home).toBe(false);
	expect(readPrefs('{"page":9,"home":true}').home).toBe(true);
});

test('the notes style an earlier version kept is forgotten, and nothing else', () => {
	expect(readPrefs('{"notes":"fold","page":9}')).toMatchObject({ page: 9 });
	expect(readPrefs('{"notes":"fold"}')).not.toHaveProperty('notes');
});

test('the speed is one of those offered, or as it was recited', () => {
	expect(readPrefs(null).speed).toBe(1);
	expect(readPrefs('{"speed":0.75}').speed).toBe(0.75);
	expect(readPrefs('{"speed":3}').speed).toBe(1);
	expect(readPrefs('{"speed":"1.5"}').speed).toBe(1);
});

test('silent unless pings were asked for', () => {
	expect(readPrefs(null).cues).toBe('silent');
	expect(readPrefs('{"cues":"pings"}').cues).toBe('pings');
	expect(readPrefs('{"cues":"reciter"}').cues).toBe('reciter');
	expect(readPrefs('{"cues":"loud"}').cues).toBe('silent');
});

test('voice mode settings are absent on first visit and validated when remembered', () => {
	expect(readPrefs(null).voice).toBeUndefined();
	expect(
		readPrefs(
			JSON.stringify({
				voice: {
					act: 'ask',
					unit: 'sura',
					from: 2,
					to: 3,
					a0: 58,
					a1: 10,
					count: 7,
					len: 2,
					lenUnit: 'page',
				},
			}),
		).voice,
	).toEqual({ act: 'ask', unit: 'sura', from: 2, to: 3, a0: 58, a1: 10, count: 7, len: 2, lenUnit: 'page' });
	expect(
		readPrefs(JSON.stringify({ voice: { act: 'bogus', unit: 'bad', from: -3, count: 99, lenUnit: 'x' } }))
			.voice,
	).toEqual({ act: 'listen', unit: 'juz', from: 1, to: 1, a0: 1, a1: 1, count: 5, len: 5, lenUnit: 'ayah' });
});
