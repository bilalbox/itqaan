import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { plain, questions } from '../../src/lib/lookalikes.ts';
import type { PageData } from '../../src/lib/types.ts';
import { rivals } from '../../src/listen/swaps.ts';

const page = (p: number): PageData => JSON.parse(readFileSync(`public/data/p${p}.json`, 'utf8'));
const refs = (places: { s: number; a: number }[]) => places.map((r) => `${r.s}:${r.a}`);

test('14:2 adds Quranpedia v2 counterparts 42:53 and 34:1 and produces a valid test question', () => {
	const v = page(255).v['14:2'];
	const allRefs = new Set(v.mt.flatMap((m) => refs(m.there)));
	expect(allRefs).toContain('42:53');
	expect(allRefs).toContain('34:1');
	const qs = questions(v);
	expect(qs.length).toBeGreaterThanOrEqual(1);
	expect(qs[0].opts.map(plain)).toContain('ٱللَّهِ');
});

test('15:5 links identical ayah 23:43 with next-ayah continuation and no bogus test question', () => {
	const v = page(262).v['15:5'];
	const m = v.mt.find((x) => x.i === 0 && x.n === 7)!;
	expect(m).toBeDefined();
	expect(refs(m.there)).toEqual(['23:43']);
	expect(m.here.post.length).toBeGreaterThan(0);
	expect(m.there[0].post.length).toBeGreaterThan(0);
	expect(questions(v)).toHaveLength(0);
});

test('13:2 includes 31:29 (لأجل vs إلى أجل) and produces a valid test question', () => {
	const v = page(249).v['13:2'];
	const m = v.mt.find((x) => x.there.some((r) => r.s === 31 && r.a === 29))!;
	expect(m).toBeDefined();
	expect(questions(v).length).toBeGreaterThanOrEqual(1);
});

test('11:2 includes 51:50/51:51 and excludes spelling-only 11:26 (ألا vs أن لا)', () => {
	const v = page(221).v['11:2'];
	const allRefs = new Set(v.mt.flatMap((m) => refs(m.there)));
	expect(allRefs).toContain('51:50');
	expect(allRefs).toContain('51:51');
	expect(allRefs).not.toContain('11:26');
	expect(questions(v).length).toBeGreaterThanOrEqual(1);
	const rs = rivals(v, 0, '11:2', 221);
	expect(rs.some((r) => r.alts.some((a) => a.k === '11:26'))).toBe(false);
});

test('10:1 and 14:1 opening groups stay clean without empty-gap collisions', () => {
	const m10 = page(208).v['10:1'].mt.find((x) => x.i === 0 && x.n === 1)!;
	expect(refs(m10.there)).toEqual(['11:1', '12:1', '14:1', '15:1']);
	expect(m10.here.post).toContain('ٱلۡحَكِيمِ');
	expect(m10.here.mid[0][1]).toBe(0);

	const m14 = page(255).v['14:1'].mt.find((x) => x.i === 0 && x.n === 1)!;
	expect(refs(m14.there)).toEqual(['10:1', '11:1', '12:1', '15:1']);
	expect(refs(m14.there)).not.toContain('38:29');
});

test('14:3 and 14:5 omit weakly-anchored false n=0 gaps', () => {
	const r14_3 = new Set(page(255).v['14:3'].mt.flatMap((m) => refs(m.there)));
	const r14_5 = new Set(page(255).v['14:5'].mt.flatMap((m) => refs(m.there)));
	expect(r14_3).not.toContain('42:18');
	expect(r14_5).not.toContain('31:31');
});

test('15:10 includes 13:38 and 40:78', () => {
	const v = page(262).v['15:10'];
	const allRefs = new Set(v.mt.flatMap((m) => refs(m.there)));
	expect(allRefs).toContain('13:38');
	expect(allRefs).toContain('40:78');
});

test('12:2 drops the تشابه قي typo heading and keeps the explanatory rule', () => {
	const v = page(235).v['12:2'];
	const notes = v.mt.flatMap((m) => m.notes.map(([dabt]) => dabt));
	expect(notes.some((n) => n.includes('تشابه قي'))).toBe(false);
	expect(notes.some((n) => n.includes('الهمزة في الأولى تسبق الجيم'))).toBe(true);
});

test('2:5, 55:13, and 26:9 link identical ayahs beyond Surahs 10–15 with next-ayah context', () => {
	const v2 = page(2).v['2:5'];
	const m2 = v2.mt.find((x) => x.i === 0 && x.n === 8)!;
	expect(m2).toBeDefined();
	expect(refs(m2.there)).toEqual(['31:5']);
	expect(m2.here.post.length).toBeGreaterThan(0);
	expect(m2.there[0].post.length).toBeGreaterThan(0);
	expect(new Set(v2.mt.flatMap((m) => refs(m.there)))).toContain('2:157');

	for (const [p, k, n] of [
		[531, '55:13', 4],
		[367, '26:9', 5],
	] as const) {
		const v = page(p).v[k];
		const m = v.mt.find((x) => x.i === 0 && x.n === n)!;
		expect(m, k).toBeDefined();
		expect(m.there.length, k).toBe(6);
		expect(m.here.post.length, k).toBeGreaterThan(0);
		expect(m.there[0].post.length, k).toBeGreaterThan(0);
		expect(questions(v), k).toHaveLength(0);
	}
});

test('3:2 includes 27:26 and 40:8 includes 2:32', () => {
	expect(new Set(page(50).v['3:2'].mt.flatMap((m) => refs(m.there)))).toContain('27:26');
	expect(new Set(page(468).v['40:8'].mt.flatMap((m) => refs(m.there)))).toContain('2:32');
});

test('no duplicate notes, bare headings, بدون مصدر, or attachment hints across all 604 pages', () => {
	const bareHeading =
		/^\s*(?:ضبط|(?:ال)?تشابه|الضوابط\s+ف[يى]|مواضع)[^:\n]{0,55}:?(?:(?:[\s\n]*[(﴿"«{][^)﴾"»}]*[)﴾"»}]?)+(?:\s*سورة\s+\S+)?|[\s\n]+[^\n(﴿"«{}]*﴾)\s*$/;
	for (let p = 1; p <= 604; p++) {
		const d = page(p);
		for (const [k, v] of Object.entries(d.v)) {
			for (const m of v.mt) {
				const seen = new Set<string>();
				for (const [dabt, tawjih] of m.notes) {
					const full = `${dabt} ${tawjih}`;
					expect(full, k).not.toMatch(
						/بدون مصدر|حسب المرفق|كما في المرفق|انظر المرفق|في المرفق|في الصورة|بالصورة|انظر الصورة/,
					);
					if (!tawjih) expect(dabt, k).not.toMatch(bareHeading);
					const norm = dabt.split(/\s+/).join(' ').trim();
					expect(seen.has(norm), `${k} duplicate note`).toBe(false);
					seen.add(norm);
				}
			}
		}
	}
});
