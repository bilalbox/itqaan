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

test('a notes style that is no longer offered falls back to the foot of the page', () => {
	expect(readPrefs('{"notes":"card","page":9}')).toMatchObject({ notes: 'sheet', page: 9 });
	expect(readPrefs('{"notes":"fold"}').notes).toBe('fold');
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
