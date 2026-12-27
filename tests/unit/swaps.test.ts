// The other wordings that are listened for, on real pages.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { PageData } from '../../src/lib/types.ts';
import { rivals } from '../../src/listen/swaps.ts';

const page = (p: number): PageData => JSON.parse(readFileSync(`public/data/p${p}.json`, 'utf8'));
const places = (p: number, k: string, at = 0) =>
	rivals(page(p).v[k], at, k, p).map((r) => [r.i, r.n, r.alts.map((a) => [a.k, a.at, a.n])]);

test('an ayah that says the same words twice and goes on otherwise: each way is listened for at the other', () => {
	expect(places(174, '7:187', 100)).toEqual([
		[109, 1, [['7:187', 31, 1]]],
		[131, 1, [['7:187', 9, 1]]],
	]);
});

test('the same word again, or only spelled otherwise, is no other wording', () => {
	for (let p = 1; p <= 604; p += 7) {
		const d = page(p);
		for (const k of Object.keys(d.v))
			for (const r of rivals(d.v[k], 0, k, p))
				for (const a of r.alts)
					if (a.k === k && r.n === 1) expect(a.text, `${k}/${r.i}`).not.toBe(d.v[k].w[r.i].t);
	}
});
