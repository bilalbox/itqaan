import { expect, test } from 'vitest';
import { readPrefs } from '../../src/lib/prefs.svelte.ts';

test('whoever had the vowel check on has listened before', () => {
	expect(readPrefs('{"vowels":true}').listened).toBe(true);
	expect(readPrefs('{"vowels":false}').listened).toBe(false);
});

test('a notes style that is no longer offered falls back to the foot of the page', () => {
	expect(readPrefs('{"notes":"card","page":9}')).toMatchObject({ notes: 'sheet', page: 9 });
	expect(readPrefs('{"notes":"fold"}').notes).toBe('fold');
});
