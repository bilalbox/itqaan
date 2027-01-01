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

test('no duplicate notes, bare التشابه headings, بدون مصدر, or attachment hints on prototype pages', () => {
	for (const p of [208, 221, 235, 249, 255, 262]) {
		const d = page(p);
		for (const [k, v] of Object.entries(d.v)) {
			for (const m of v.mt) {
				const seen = new Set<string>();
				for (const [dabt, tawjih] of m.notes) {
					const full = `${dabt} ${tawjih}`;
					expect(full, k).not.toMatch(
						/بدون مصدر|حسب المرفق|كما في المرفق|انظر المرفق|في المرفق|في الصورة|بالصورة|انظر الصورة/,
					);
					expect(dabt, k).not.toMatch(/^\s*التشابه\s+ف[يى]\s+/);
					const norm = dabt.split(/\s+/).join(' ').trim();
					expect(seen.has(norm), `${k} duplicate note`).toBe(false);
					seen.add(norm);
				}
			}
		}
	}
});
