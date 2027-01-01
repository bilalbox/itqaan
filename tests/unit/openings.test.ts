import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { plain, questions } from '../../src/lib/lookalikes.ts';
import type { PageData } from '../../src/lib/types.ts';
import { rivals } from '../../src/listen/swaps.ts';

const page = (p: number): PageData => JSON.parse(readFileSync(`public/data/p${p}.json`, 'utf8'));
const refs = (places: { s: number; a: number }[]) => places.map((r) => `${r.s}:${r.a}`);

test('2:1 links all five other Alif-Lam-Mim surahs with ayah-2 continuations and no bogus quiz', () => {
	const v = page(2).v['2:1'];
	const m = v.mt.find((x) => x.i === 0 && x.n === 1)!;
	expect(m).toBeDefined();
	expect(refs(m.there)).toEqual(['3:1', '29:1', '30:1', '31:1', '32:1']);
	expect(m.here.post.length).toBeGreaterThan(0);
	for (const r of m.there) expect(r.post.length).toBeGreaterThan(0);
	expect(questions(v)).toHaveLength(0);
});

test('40:1 links all six other Ha-Mim surahs with ayah-2 continuations', () => {
	const v = page(467).v['40:1'];
	const m = v.mt.find((x) => x.i === 0 && x.n === 1)!;
	expect(m).toBeDefined();
	expect(refs(m.there)).toEqual(['41:1', '42:1', '43:1', '44:1', '45:1', '46:1']);
	for (const r of [m.here, ...m.there]) expect(r.post.length).toBeGreaterThan(0);
	expect(questions(v)).toHaveLength(0);
});

test('40:2 contrasts al-Alim against al-Hakim in 39:1, 45:2 and 46:2 for quiz and listening', () => {
	const d = page(467);
	const v = d.v['40:2'];
	const m = v.mt.find((x) => x.i === 5 && x.n === 1)!;
	expect(m).toBeDefined();
	expect(refs(m.there).sort()).toEqual(['39:1', '45:2', '46:2']);
	const qs = questions(v);
	expect(qs).toHaveLength(1);
	expect(qs[0].opts.map(plain)).toContain('ٱلۡعَلِيمِ');
	expect(qs[0].opts.map(plain)).toContain('ٱلۡحَكِيمِ');
	const rs = rivals(v, 0, '40:2', 467);
	expect(rs.some((r) => r.i === 5 && r.alts.some((a) => a.text === 'ٱلۡحَكِيمِ'))).toBe(true);
});

test('10:1 and 12:1 include the Tilka Ayat al-Kitab family and ask al-Hakim vs al-Mubin', () => {
	const v10 = page(208).v['10:1'];
	const m10 = v10.mt.find((x) => x.i === 4 && x.n === 1)!;
	expect(m10).toBeDefined();
	expect(refs(m10.there)).toEqual(['12:1', '13:1', '15:1', '26:2', '28:2', '31:2']);
	const q10 = questions(v10).find((q) => q.m.i === 4)!;
	expect(q10).toBeDefined();
	expect(q10.opts.map(plain)).toEqual(expect.arrayContaining(['ٱلۡحَكِيمِ', 'ٱلۡمُبِينِ']));

	const v12 = page(235).v['12:1'];
	const m12 = v12.mt.find((x) => x.i === 4 && x.n === 1)!;
	expect(m12).toBeDefined();
	expect(refs(m12.there)).toEqual(['10:1', '13:1', '15:1', '26:2', '28:2', '31:2']);
	const q12 = questions(v12).find((q) => q.m.i === 4)!;
	expect(q12).toBeDefined();
	expect(q12.opts.map(plain)).toEqual(expect.arrayContaining(['ٱلۡمُبِينِ', 'ٱلۡحَكِيمِ']));
});

test('13:1 contrasts Alif-Lam-Mim-Ra against Alif-Lam-Ra in 10:1, 12:1 and 15:1', () => {
	const v13 = page(249).v['13:1'];
	const m13 = v13.mt.find((x) => x.i === 0 && x.n === 1)!;
	expect(m13).toBeDefined();
	expect(m13.here.mid[0][0]).toBe('الٓمٓرۚ');
	expect(refs(m13.there)).toEqual(['10:1', '12:1', '15:1']);
	expect(m13.there[0].mid[0][0]).toBe('الٓرۚ');
});

test('identical opening ayah-2 siblings carry cross-ayah post continuations', () => {
	for (const [p, k, twin] of [
		[367, '26:2', '28:2'],
		[385, '28:2', '26:2'],
		[489, '43:2', '44:2'],
		[496, '44:2', '43:2'],
		[499, '45:2', '46:2'],
		[502, '46:2', '45:2'],
	] as const) {
		const m = page(p).v[k].mt.find((x) => x.i === 0 && x.n >= 2)!;
		expect(m, k).toBeDefined();
		expect(refs(m.there), k).toContain(twin);
		expect(m.here.post.length, k).toBeGreaterThan(0);
		for (const r of m.there) expect(r.post.length, `${k}->${r.s}:${r.a}`).toBeGreaterThan(0);
	}
});
