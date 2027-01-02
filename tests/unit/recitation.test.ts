// A recitation without a screen: what is revealed, what marks a word and what eases it, and taking a slip back.
import { expect, test } from 'vitest';
import { before, Recitation, type Report, slipId } from '../../src/lib/recitation.ts';
import { Weak } from '../../src/lib/weak.svelte.ts';
import { onDevice } from './device.ts';

/** a recitation of ayat of three words each, with a clock that only moves when told */
function begin() {
	const weak = new Weak();
	weak.clear();
	let time = 0;
	let moves = 0;
	const told: string[][] = [];
	const r = new Recitation(
		weak,
		() => 3,
		{ changed: (ks) => told.push([...ks]), moved: () => moves++ },
		() => time,
	);
	return {
		r,
		weak,
		/** the ayat that changed, each time */
		told,
		moves: () => moves,
		wait: (ms: number) => {
			time += ms;
		},
		/** a mark left from an earlier day */
		marked: (id: string, level: number) => weak.restore(new Map([[id, [level, level, '2026-01-01']]])),
		level: (id: string) => weak.marks[id]?.[0] ?? 0,
	};
}
const word = (w: number, k = '2:1'): Report => ({ type: 'word', k, w });
const slip = (w: number, alt?: string): Report => ({
	type: 'slip',
	about: alt ? 'swap' : 'skip',
	words: [{ k: '2:1', w }],
	alt,
});

test('ayat sort as the mushaf does', () => {
	expect(['10:1', '2:10', '2:9'].sort(before)).toEqual(['2:9', '2:10', '10:1']);
});

test('a peek marks once in an attempt, and again in the next', () => {
	const { r, level } = begin();
	expect(r.peek('2:1', 1)).toBe('first');
	expect(r.peek('2:1', 1)).toBe('no');
	r.hide(['2:1']);
	expect(r.peek('2:1', 1)).toBe('yes');
	expect(level('2:1/1')).toBe(2);
});

test('a mark eases when the ayah is recited, not when it is rushed', () => {
	const x = begin();
	x.marked('2:1/0', 2);
	x.marked('2:2/0', 2);
	x.r.recited('2:1');
	x.wait(800);
	x.r.recited('2:2');
	expect([x.level('2:1/0'), x.level('2:2/0')]).toEqual([2, 1]);
});

test('revealing is not reciting', () => {
	const x = begin();
	x.marked('2:1/0', 2);
	x.wait(10_000);
	x.r.reveal(['2:1']);
	expect(x.r.isShown('2:1')).toBe(true);
	expect(x.level('2:1/0')).toBe(2);
});

test('an ayah is revealed once all its words are heard, and hearing does not move the reader', () => {
	const x = begin();
	x.r.heard([word(0), word(1)]);
	expect([x.r.isShown('2:1'), x.r.isHidden('2:1', 1), x.r.isHidden('2:1', 2)]).toEqual([false, false, true]);
	x.r.heard([word(2)]);
	expect(x.r.isShown('2:1')).toBe(true);
	expect(x.moves()).toBe(0);
	x.r.hide(['2:1']);
	expect([x.r.isHidden('2:1', 0), x.moves()]).toEqual([true, 1]);
});

test('a possible slip marks, and taking it back leaves no trace', () => {
	const x = begin();
	x.marked('2:1/1', 1);
	expect(x.r.heard([slip(1, 'other')])).toMatchObject({ slips: 1, first: false });
	const other = x.r.slipAt('2:1', 1)!;
	expect([other.alt, x.level('2:1/1')]).toEqual(['other', 2]);
	x.r.takeBack(other);
	expect([x.r.slipAt('2:1', 1), x.level('2:1/1')]).toEqual([undefined, 1]);
});

test('a word left out is marked and stays hidden until it is said', () => {
	const x = begin();
	x.r.heard([word(0), slip(1)]);
	expect([x.r.isHidden('2:1', 1), !!x.r.slipAt('2:1', 1), x.level('2:1/1')]).toEqual([true, true, 1]);
	expect(x.r.heard([slip(1)]).slips, 'asked once').toBe(0);
	expect(x.r.heard([word(1)]).right).toEqual(['2:1/1']);
	expect(x.r.heard([word(1)]).right, 'said once').toEqual([]);
	expect([x.r.isHidden('2:1', 1), x.r.slipAt('2:1', 1), x.level('2:1/1')]).toEqual([false, undefined, 1]);
});

test('a marked gap is shown when it is tapped, when it is taken back, or when the ayah is over', () => {
	const x = begin();
	x.r.heard([word(0), slip(1)]);
	x.r.uncover('2:1', 1);
	expect([x.r.isHidden('2:1', 1), !!x.r.slipAt('2:1', 1), x.moves()]).toEqual([false, true, 0]);
	const y = begin();
	y.r.heard([word(0), slip(1)]);
	y.r.takeBack(y.r.slipAt('2:1', 1)!);
	expect([y.r.isHidden('2:1', 1), y.level('2:1/1')]).toEqual([false, 0]);
	const z = begin();
	z.r.heard([word(0), slip(1)]);
	z.r.heard([word(2)]);
	expect([z.r.isShown('2:1'), !!z.r.slipAt('2:1', 1)]).toEqual([true, true]);
	const late = begin(); // begun at the second word
	late.r.heard([slip(1), word(2)]);
	expect([late.r.isHidden('2:1', 0), late.r.isHidden('2:1', 1)]).toEqual([true, false]);
});

test('what a slip is about, and a swap over two words shown together', () => {
	const x = begin();
	const words = [0, 1].map((w) => ({ k: '2:1', w }));
	expect(x.r.heard([{ type: 'slip', about: 'swap', words, alt: 'other' }]).asked).toEqual([
		{ k: '2:1', from: 0, to: 1, about: 'swap', alt: 'other' },
	]);
	expect(x.r.slipAt('2:1', 0)?.about).toBe('swap');
	x.r.uncover('2:1', 1);
	expect(x.r.isHidden('2:1', 0)).toBe(false);
	x.r.reveal(['2:2']);
	x.r.doubted('2:2', [
		{ word: 0, heard: ['', 'a', ''], was: ['', 'i', ''] },
		{ word: 1, heard: null, was: ['', 'b', ''] },
	]);
	expect([0, 1].map((w) => x.r.doubtAt('2:2', w)?.about)).toEqual(['vowel', 'letter']);
});

test('taking a slip back keeps what a peek had already marked', () => {
	const x = begin();
	x.r.peek('2:1', 1);
	x.r.heard([slip(1)]);
	x.r.takeBack(x.r.slipAt('2:1', 1)!);
	expect(x.level('2:1/1')).toBe(1);
});

test('going back and saying it right removes the question, not the mark', () => {
	const x = begin();
	x.r.heard([slip(1)]);
	x.r.heard([word(1)]);
	expect([x.r.slipAt('2:1', 1), x.level('2:1/1')]).toEqual([undefined, 1]);
});

test('a slip about words already out proves nothing', () => {
	const x = begin();
	x.r.reveal(['2:1']);
	expect(x.r.heard([slip(1)]).slips).toBe(0);
	expect(x.level('2:1/1')).toBe(0);
});

test('letters and vowels are questioned only in words already said, once for each word', () => {
	const x = begin();
	const said: Parameters<typeof x.r.doubted>[1] = [{ word: 1, heard: ['', 'a', ''], was: ['', 'i', ''] }];
	x.r.doubted('2:1', said);
	expect(x.r.doubts()).toEqual([]);
	x.r.reveal(['2:1']);
	x.r.doubted('2:1', said);
	const [first] = x.r.doubts();
	x.r.doubted('2:1', said);
	expect(x.r.doubts()).toEqual([first]);
	expect(x.r.misses(['2:1'])).toEqual({ peeks: 0, words: 0, sounds: 1 });
});

test('a letter or a vowel marks no word as weak and is no open slip; taken back or said again it is gone', () => {
	const x = begin();
	const doubt = (w: number) => x.r.doubted('2:1', [{ word: w, heard: ['', 'a', ''], was: ['', 'i', ''] }]);
	x.marked('2:1/0', 2);
	x.r.reveal(['2:1']);
	for (const w of [0, 1, 2]) doubt(w);
	expect([0, 1].map((w) => x.level(`2:1/${w}`))).toEqual([2, 0]);
	expect([x.r.openSlips(), x.r.slipAt('2:1', 1)]).toEqual([[], undefined]);
	x.r.peek('2:1', 1);
	x.r.takeBack(x.r.doubtAt('2:1', 1)!);
	expect(x.level('2:1/1'), 'what was missed otherwise stays').toBe(1);
	expect(x.r.heard([word(0)]).right, 'nothing is told of it').toEqual([]);
	expect(x.r.doubts().map(slipId)).toEqual(['2:1/2']);
	expect(x.r.misses(['2:1']).sounds).toBe(1);
});

test('a word with a vowel in question that is then left out is told of as left out', () => {
	const x = begin();
	x.r.heard([0, 1, 2].map((w) => word(w)));
	x.r.doubted('2:1', [{ word: 1, heard: ['', 'a', ''], was: ['', 'i', ''] }]);
	x.r.again(['2:1']);
	expect(x.r.heard([slip(1)]).asked).toHaveLength(1);
	expect([x.r.doubts(), x.level('2:1/1')]).toEqual([[], 1]);
	expect(x.r.misses(['2:1'])).toEqual({ peeks: 0, words: 1, sounds: 0 });
});

test('hiding from an ayah hides it and those after', () => {
	const { r } = begin();
	r.reveal(['2:1', '2:2', '2:10']);
	r.hideFrom('2:2');
	expect(['2:1', '2:2', '2:10'].map(r.isShown)).toEqual([true, false, false]);
});

test('openSlips lists each open possible slip once in mushaf order, and updates when put right or taken back', () => {
	const x = begin();
	x.r.heard([
		{
			type: 'slip',
			about: 'swap',
			words: [
				{ k: '2:2', w: 0 },
				{ k: '2:2', w: 1 },
			],
			alt: 'other',
		},
		slip(1),
	]);
	expect(x.r.openSlips().map(({ k, from, about }) => [k, from, about])).toEqual([
		['2:1', 1, 'skip'],
		['2:2', 0, 'swap'],
	]);
	x.r.takeBack(x.r.slipAt('2:1', 1)!);
	expect(x.r.openSlips().map(slipId)).toEqual(['2:2/0']);
});

test('says which ayat changed, so that no more than those are drawn again', () => {
	const { r, told } = begin();
	r.heard([word(0), slip(1), word(2), word(0, '2:2')]);
	r.takeBack(r.slipAt('2:1', 1)!);
	r.peek('2:3', 0);
	r.recited('2:4');
	r.hide(['2:1', '2:2']);
	expect(told).toEqual([['2:1', '2:2'], ['2:1'], ['2:3'], ['2:4'], ['2:1', '2:2']]);
});

test('what another tab kept is not undone by the next miss here', () => {
	const storage = onDevice();
	const { r, weak } = begin();
	r.peek('2:1', 0);
	storage.setItem(
		'itqaan-weak-words',
		JSON.stringify({ '2:1/0': [1, 1, '2026-01-01'], '3:1/0': [2, 2, '2026-01-01'] }),
	);
	r.peek('2:1', 1); // before this tab has been told
	expect(Object.keys(weak.marks).sort()).toEqual(['2:1/0', '2:1/1', '3:1/0']);
	r.heard([slip(2)]);
	r.takeBack(r.slipAt('2:1', 2)!);
	expect(Object.keys(JSON.parse(storage.getItem('itqaan-weak-words')!)).sort()).toEqual([
		'2:1/0',
		'2:1/1',
		'3:1/0',
	]);
});

test('an ayah is begun once any of it is out or in question, and no more once it is hidden', () => {
	const { r } = begin();
	expect(r.isBegun('2:1')).toBe(false);
	r.heard([word(0)]);
	expect([r.isShown('2:1'), r.isBegun('2:1'), r.isBegun('2:2')]).toEqual([false, true, false]);
	r.hide(['2:1']);
	expect(r.isBegun('2:1')).toBe(false);
	r.heard([slip(1)]);
	expect(r.isBegun('2:1')).toBe(true);
	r.hide(['2:1']);
	r.reveal(['2:1']);
	expect(r.isBegun('2:1')).toBe(true);
	expect(r.recalled('2:1'), 'shown, not known').toBeUndefined();
});

const part = (...words: [string, number][]): Report => ({
	type: 'slip',
	about: 'passed',
	words: words.map(([k, w]) => ({ k, w })),
});
const ayah = (k: string) => [0, 1, 2].map((w) => word(w, k));
const whole = (k: string): [string, number][] => [0, 1, 2].map((w) => [k, w]);

test('two ayat passed over: one question, where they begin, and the way back until both are said', () => {
	const x = begin();
	x.r.heard([...ayah('2:1'), ...ayah('2:4')]);
	const out = x.r.heard([part(...whole('2:2'), ...whole('2:3'))]);
	expect(out.asked.map(({ k, from, to, about }) => [k, from, to, about])).toEqual([['2:2', 0, 2, 'passed']]);
	expect(x.r.passed()).toEqual({ k: '2:2', w: 0 });
	expect([x.level('2:2/0'), x.level('2:3/0')], 'only its beginning was missed').toEqual([1, 0]);
	// passed over again: told again, and no further miss
	expect(x.r.heard([part(...whole('2:2'), ...whole('2:3'))])).toMatchObject({
		slips: 0,
		asked: [{ k: '2:2' }],
	});
	expect(x.level('2:2/0')).toBe(1);
	x.r.heard(ayah('2:2'));
	expect(x.r.openSlips()).toEqual([]);
	expect(x.r.heard([part(...whole('2:3'))]).slips, 'the rest of it is a part of its own').toBe(1);
	x.r.heard(ayah('2:3'));
	expect([x.r.passed(), x.r.isShown('2:3')]).toEqual([null, true]);
	expect(x.r.heard([part(...whole('2:4'))]).asked, 'what has been said is not passed over').toEqual([]);
});
test('a part passed over inside an ayah stays hidden at its end, and is shown once the rest was said after the qari', () => {
	const weak = new Weak();
	weak.clear();
	const r = new Recitation(weak, () => 9);
	const say = (...ws: number[]) => r.heard(ws.map((w) => word(w)));
	say(0, 1, 7, 8);
	r.heard([part(...[2, 3, 4, 5, 6].map((w): [string, number] => ['2:1', w]))]);
	expect([2, 6].map((w) => r.isHidden('2:1', w))).toEqual([true, true]);
	say(5, 6); // he has said the first three
	expect([r.passed(), r.isShown('2:1')]).toEqual([null, true]);
	expect(r.openSlips(), 'they were still missed').toHaveLength(1);
});
test('a part said right after all is shown, and they are followed after it', () => {
	const x = begin();
	x.r.heard([...ayah('2:1'), ...ayah('2:3'), part(...whole('2:2'))]);
	x.r.takeBack(x.r.slipAt('2:2', 0)!);
	expect([x.r.isShown('2:2'), x.r.passed(), x.level('2:2/0'), x.moves()]).toEqual([true, null, 0, 1]);
});
test('a word taken as said that was another is questioned; gone back to, a slip counts and is told again', () => {
	const x = begin();
	const other: Report = { type: 'slip', about: 'other', words: [{ k: '2:1', w: 1 }] };
	x.r.heard(ayah('2:1'));
	expect(x.r.heard([other]).asked).toMatchObject([{ about: 'other', from: 1 }]);
	expect(x.r.heard([other]).asked, 'once').toEqual([]);
	x.r.retry([0, 1, 2].map((w) => ({ k: '2:1', w })));
	expect(x.r.heard([slip(1), slip(2)]).asked.map((s) => s.from)).toEqual([1, 2]);
	expect(x.r.heard([slip(1), slip(2)]).asked).toEqual([]);
	x.r.retry([{ k: '2:1', w: 1 }]);
	expect(x.r.heard([word(1)]).right).toEqual(['2:1/1']);
});
