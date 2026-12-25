// SPDX-License-Identifier: LicenseRef-NPL-1.3 (LICENSES/NPL-1.3.txt): it follows Quran Lab's documentation.
// Quran Lab's published vectors for the feedback engine: every number and every flag has to match. Run: node --test tests/*.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { check } from '../prototype/listen/feedback.js';
const V = JSON.parse(fs.readFileSync(new URL('fixtures/engine-vectors-v4.0.0.json', import.meta.url))), by = new Map(V.cases.map(c => [c.id, c])), tol = V.tolerance.llr, clip = x => Math.min(30, Math.max(-30, x));
const head = h => { const b = Buffer.from(h.float32le_base64, 'base64'); return { frames: h.frames, classes: h.classes, values: new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) }; };
function changed(c) { const k = JSON.parse(V.calibration); for (const [path, v] of Object.entries(c.calibration_changes)) { const p = path.split('.'), last = p.pop(); let o = k; for (const x of p) o = o[x]; assert.ok(last in o, path); o[last] = v; } return k; }
const cases = V.cases.filter(c => c.heads || c.heads_from); assert.ok(cases.length > 20);
const near = (a, b, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} is not ${b}`);
for (const c of cases) test(`${c.id} ${c.kind}`, () => {
  const h = c.heads ?? by.get(c.heads_from).heads, heads = { log_probs: head(h.log_probs), inter1_log_probs: head(h.inter1_log_probs) }, calibration = changed(c);
  for (const preset of V.presets.sites) {
    const r = check({ heads, calibration, context: c.context, ...c.input, preset, optIn: c.opt_in });
    assert.deepEqual(r.path, c.path); assert.deepEqual(r.pathWord, c.path_word); assert.equal(r.sites.length, c.sites.length);
    r.sites.forEach((s, n) => { const w = c.sites[n], m = `site ${s.i}`; assert.deepEqual([s.i, s.window, s.word], [w.i, w.window, w.word]); assert.deepEqual(Object.keys(s.classes).sort(), Object.keys(w.classes).sort());
      for (const [k, x] of Object.entries(w.classes)) { const y = s.classes[k]; assert.deepEqual(y.alternative, x.alternative, `${m} ${k}`); near(y.value, x.fused, `${m} ${k} fused`); near(clip(y.a), x.llr_log_probs, `${m} ${k} A`); near(clip(y.b), x.llr_inter1, `${m} ${k} B`); }
      assert.deepEqual([s.over, s.flag?.cls ?? null], [w.flagged[preset].classes, w.flagged[preset].site_class], `${m} ${preset}`); });
    const must = (c.must_flag[preset] ?? []).filter(([, k]) => calibration.classes.includes(k)); assert.deepEqual(r.sites.filter(s => s.flag).map(s => [s.i, s.flag.cls]), must);
  }
});
