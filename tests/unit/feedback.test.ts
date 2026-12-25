// SPDX-License-Identifier: LicenseRef-NPL-1.3 (LICENSES/NPL-1.3.txt): it follows Quran Lab's documentation.
// Quran Lab's published vectors for the feedback engine: every number and every flag has to match.
import { describe, expect, test } from 'vitest';
import { type Calibration, check, type Head } from '../../src/listen/feedback.ts';
import vectors from '../fixtures/engine-vectors-v4.0.0.json';

interface RawHead {
	float32le_base64: string;
	frames: number;
	classes: number;
}
interface Case {
	id: string;
	kind: string;
	context: string;
	heads?: { log_probs: RawHead; inter1_log_probs: RawHead };
	heads_from?: string;
	calibration_changes: Record<string, unknown>;
	input: { units: number[]; words: number[] };
	opt_in: string[];
	path: number[];
	path_word: number[];
	must_flag: Record<string, [number, string][] | undefined>;
	sites: {
		i: number;
		window: number[];
		word: number;
		classes: Record<
			string,
			{ alternative: number[]; fused: number; llr_log_probs: number; llr_inter1: number }
		>;
		flagged: Record<string, { classes: string[]; site_class: string | null }>;
	}[];
}
const all = vectors.cases as unknown as Case[];
const cases = all.filter((c) => c.heads || c.heads_from);
const tolerance = vectors.tolerance.llr;
const clip = (x: number) => Math.min(30, Math.max(-30, x));

function head(h: RawHead): Head {
	const b = Buffer.from(h.float32le_base64, 'base64');
	return {
		frames: h.frames,
		classes: h.classes,
		values: new Float32Array(new Uint8Array(b).buffer),
	};
}
function changed(c: Case): Calibration {
	const k = JSON.parse(vectors.calibration);
	for (const [path, v] of Object.entries(c.calibration_changes)) {
		const names = path.split('.');
		const last = names.pop()!;
		const o = names.reduce((x, name) => x[name], k);
		expect(o, path).toHaveProperty([last]);
		o[last] = v;
	}
	return k;
}
const near = (a: number, b: number, what: string) =>
	expect(Math.abs(a - b), `${what}: ${a} is not ${b}`).toBeLessThanOrEqual(tolerance);

test('all the cases are here', () => expect(cases).toHaveLength(29));

describe.each(cases)('$id $kind', (c) => {
	const h = c.heads ?? all.find((x) => x.id === c.heads_from)!.heads!;
	const heads = { log_probs: head(h.log_probs), inter1_log_probs: head(h.inter1_log_probs) };
	test.each(vectors.presets.sites)('%s', (preset) => {
		const calibration = changed(c);
		const r = check({ heads, calibration, context: c.context, ...c.input, preset, optIn: c.opt_in });
		expect(r.path).toEqual(c.path);
		expect(r.pathWord).toEqual(c.path_word);
		expect(r.sites).toHaveLength(c.sites.length);
		r.sites.forEach((s, n) => {
			const want = c.sites[n];
			expect([s.i, s.window, s.word]).toEqual([want.i, want.window, want.word]);
			expect(Object.keys(s.classes).sort()).toEqual(Object.keys(want.classes).sort());
			for (const [k, x] of Object.entries(want.classes)) {
				const y = s.classes[k];
				expect(y.alternative, `site ${s.i} ${k}`).toEqual(x.alternative);
				near(y.value, x.fused, `site ${s.i} ${k} fused`);
				near(clip(y.a), x.llr_log_probs, `site ${s.i} ${k} A`);
				near(clip(y.b), x.llr_inter1, `site ${s.i} ${k} B`);
			}
			const flagged = want.flagged[preset];
			expect([s.over, s.flag?.cls ?? null]).toEqual([flagged.classes, flagged.site_class]);
		});
		const must = (c.must_flag[preset] ?? []).filter(([, k]) => calibration.classes.includes(k));
		expect(r.sites.flatMap((s) => (s.flag ? [[s.i, s.flag.cls]] : []))).toEqual(must);
	});
});
