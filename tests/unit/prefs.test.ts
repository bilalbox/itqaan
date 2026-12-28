import { expect, test, vi } from 'vitest';
import { readPrefs } from '../../src/lib/prefs.svelte.ts';
import { onDevice } from './device.ts';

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

/** itqaan opened in another tab */
async function tab() {
	vi.resetModules();
	return import('../../src/lib/prefs.svelte.ts');
}
test('what was chosen in one tab is not undone by turning a page in another', async () => {
	const storage = onDevice();
	const [one, two] = [await tab(), await tab()];
	Object.assign(one.prefs, { qari: 'husary', lang: 'id', page: 50 });
	one.save();
	two.prefs.page = 9;
	two.save();
	expect(readPrefs(storage.getItem('itqaan'))).toMatchObject({ qari: 'husary', lang: 'id', page: 9 });
	expect(two.prefs, 'and is taken in').toMatchObject({ qari: 'husary', lang: 'id', page: 9 });
	one.prefs.marks = false;
	one.save();
	expect(one.prefs.page, 'each tab has its own place').toBe(50);
	expect(readPrefs(storage.getItem('itqaan')).page, 'the one that moved last is where it opens').toBe(9);
});

test('a choice made in another tab is told of, and a page turned there is not', async () => {
	const heeding: ((e: { key: string }) => void)[] = [];
	onDevice();
	vi.stubGlobal('addEventListener', (_: string, f: (e: { key: string }) => void) => heeding.push(f));
	const [one, two] = [await tab(), await tab()];
	const told = vi.fn();
	two.onChosen(told);
	const tell = () => {
		for (const f of heeding) f({ key: 'itqaan' });
	};
	one.prefs.page = 50;
	one.save();
	tell();
	expect(told).not.toHaveBeenCalled();
	one.prefs.theme = 'dark';
	one.save();
	tell();
	expect(told.mock.calls).toEqual([[['theme']]]);
	expect(two.prefs.theme).toBe('dark');
});

test('repeating a page after Prompt me is off until it is chosen', () => {
	expect(readPrefs(null).repeat).toBe(false);
	expect(readPrefs('{"repeat":true}').repeat).toBe(true);
	expect(readPrefs('{"repeat":"yes"}').repeat).toBe(false);
});
