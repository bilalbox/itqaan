// What a qari corrects, and when: the listening around it is in listener.test.ts, and with the real model in tests/e2e.
import { expect, test } from 'vitest';
import { Prompts, phrases } from '../../src/lib/prompts.ts';

const all = () => true;

test('up to the ayah that has ended, oldest first, and each once', () => {
	const p = new Prompts();
	p.ask(['2:60/3']);
	p.ask(['2:59/7', '2:59/8']);
	p.ask(['2:59/2']);
	expect(p.take('2:59', all)).toEqual([
		{ k: '2:59', from: 2, to: 2 },
		{ k: '2:59', from: 7, to: 8 },
	]);
	expect(p.take('2:59', all)).toEqual([]);
	expect(p.take('2:60', all)).toEqual([{ k: '2:60', from: 3, to: 3 }]);
});
test('not what was put right or taken back meanwhile', () => {
	const p = new Prompts();
	p.ask(['2:59/2']);
	p.ask(['2:59/5']);
	expect(p.take('2:59', (_, w) => w === 5)).toEqual([{ k: '2:59', from: 5, to: 5 }]);
	expect(p.take('2:59', all)).toEqual([]);
});
test('what could not be told waits for the next ayah to end; moving on by hand forgets it', () => {
	const p = new Prompts();
	p.ask(['2:59/2']);
	p.giveBack(p.take('2:59', all));
	p.ask(['2:60/1']);
	expect(p.take('2:60', all).map((x) => x.k)).toEqual(['2:59', '2:60']);
	p.ask(['2:61/1']);
	p.forget();
	expect(p.take('2:61', all)).toEqual([]);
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
