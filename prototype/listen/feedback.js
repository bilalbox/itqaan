// SPDX-License-Identifier: LicenseRef-NPL-1.3 (LICENSES/NPL-1.3.txt): it follows Quran Lab's documentation.
// The documented feedback engine for Quran Lab's model: https://sdk.quranlab.ai/docs/engine, steps 1 to 9 (letters, vowels
// and vowel lengths). Read that page before changing anything here; tests/feedback.test.mjs must keep passing.
// It compares how likely the whole take is under what the ayah has with how likely it is under each small change to it. Every
// threshold comes from the loaded model's own calibration, never from this file.
const BLANK = 0, BAR = 1, V = 38, INF = -Infinity;
const isLetter = u => u >= 2 && u <= 29, isVowel = u => u >= 31 && u <= 36, isConsonant = u => u >= 2 && u <= 30; // 30: the ikhfa nasal
const add = (a, b) => a === INF ? b : b === INF ? a : a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b));

/** One head against one path: LL(path), and ll(i, j, W), the likelihood with units i to j replaced by W. */
function scorer({ values, frames: T, classes }, P, foldBar, only) {
  if (classes !== V) throw Error(`feedback: ${classes} classes, expected ${V}`);
  const L = Float64Array.from(values), U = P.length, M = Array.from;
  if (foldBar) for (let t = 0; t < T; t++) { const o = t * V; L[o] = add(L[o], L[o + BAR]); L[o + BAR] = INF; }
  // forward: aL[u] in unit u, aB[u] in the blank before unit u; backward: bL, bB the same places, this frame included
  const grid = n => M({ length: n }, () => new Float64Array(T).fill(INF)), aL = grid(U), aB = grid(U + 1), bL = grid(U), bB = grid(U + 1);
  for (let t = 0; t < T; t++) { const o = t * V, bl = L[o], p = t - 1;
    for (let u = 0; u <= U; u++) {
      aB[u][t] = bl + (t ? add(aB[u][p], u ? aL[u - 1][p] : INF) : u ? INF : 0);
      if (u < U) aL[u][t] = L[o + P[u]] + (t ? add(add(aL[u][p], aB[u][p]), u && P[u] !== P[u - 1] ? aL[u - 1][p] : INF) : u ? INF : 0);
    } }
  if (only) return { whole: add(aL[U - 1][T - 1], aB[U][T - 1]) };
  for (let t = T - 1; t >= 0; t--) { const o = t * V, bl = L[o], n = t + 1, last = n === T;
    for (let u = U; u >= 0; u--) {
      bB[u][t] = bl + (last ? u === U ? 0 : INF : add(bB[u][n], u < U ? bL[u][n] : INF));
      if (u < U) bL[u][t] = L[o + P[u]] + (last ? u === U - 1 ? 0 : INF : add(add(bL[u][n], bB[u + 1][n]), u + 1 < U && P[u + 1] !== P[u] ? bL[u + 1][n] : INF));
    } }
  const ll = (i, j, W) => {
    const m = W.length, l = new Float64Array(m).fill(INF), b = new Float64Array(m).fill(INF), next = j < U ? P[j] : -1, from = i ? P[i - 1] : -1; let sum = INF;
    for (let t = 0; t <= T; t++) { const p = t - 1, o = t * V;
      // everything before the window has just ended at frame p: how it may enter a unit x at frame t
      const enter = x => t ? add(aB[i][p], i && x !== from ? aL[i - 1][p] : INF) : i ? INF : 0;
      const left = m ? add(b[m - 1], W[m - 1] !== next ? l[m - 1] : INF) : enter(next);
      if (t === T) return next < 0 ? left : sum;
      if (next >= 0 && left !== INF) sum = add(sum, left + bL[j][t]);
      for (let q = m - 1; q >= 0; q--) { // from the last unit back, so l[q - 1] and b[q - 1] are still last frame's
        const into = q ? add(b[q - 1], W[q] !== W[q - 1] ? l[q - 1] : INF) : enter(W[0]);
        b[q] = L[o] + add(b[q], l[q]); l[q] = L[o + W[q]] + add(l[q], into);
      } }
  };
  return { whole: add(aL[U - 1][T - 1], aB[U][T - 1]), ll };
}

/** Steps 4 to 6: the places checked, and every change tried there. */
function* changes(P, i) {
  const j = i + (isVowel(P[i + 1]) ? 2 : 1), W = P.slice(i, j), put = (q, n, ...x) => [...W.slice(0, q), ...x, ...W.slice(q + n)];
  for (let q = 0; q < W.length; q++) { const u = W[q], v = isVowel(u);
    for (let x = v ? 31 : 2; x <= (v ? 36 : 30); x++) if (x !== u) yield [j, put(q, 1, x), !v ? 'cons_sub' : x === u + 3 ? 'short_to_long' : x === u - 3 ? 'long_to_short' : 'vowel_sub'];
    yield [j, put(q, 1), v ? 'vowel_del' : 'cons_del'];
    if (isConsonant(u) && !isVowel(W[q + 1])) for (let x = 31; x <= 36; x++) yield [j, put(q + 1, 0, x), 'vowel_ins'];
  }
}

/**
 * heads: { log_probs, inter1_log_probs } of the whole take. calibration: the loaded model's, parsed. units, words: the ayah's
 * expected units (word bars included) and the word of each. optIn: checks chosen beyond the validated ones.
 * Returns { path, pathWord, sites }; a site with `flag` is one to show: { cls, value, alternative }.
 */
export function check({ heads, calibration, context, units, words, preset = 'strict', optIn = [] }) {
  const cal = calibration.contexts[context], at = units.map((_, i) => i).filter(i => units[i] !== BAR), P = at.map(i => units[i]), pathWord = at.map(i => words[i]);
  const A = scorer(heads.log_probs, P, false), B = scorer(heads.inter1_log_probs, P, true), [lo, hi] = cal.fusion.clip, a = c => cal.fusion.a[c] ?? cal.fusion.a.default, sites = [];
  for (let i = 0; i < P.length; i++) {
    if (!isLetter(P[i])) continue; const classes = {}; let window;
    for (const [j, W, cls] of changes(P, i)) {
      window = P.slice(i, j); const la = A.ll(i, j, W) - A.whole, lb = B.ll(i, j, W) - B.whole; let v = a(cls) * la + (1 - a(cls)) * lb;
      v = Number.isNaN(v) ? -30 : v; v = Math.min(hi, Math.max(lo, v)); if (!classes[cls] || v > classes[cls].value) classes[cls] = { value: v, alternative: W, a: la, b: lb };
    }
    let flag = null; const over = [];
    for (const cls of calibration.classes) { const x = classes[cls], s = cal.sites[cls]; if (!x || !(x.value > s.thresholds[preset])) continue;
      if (s.status !== 'validated' && !(optIn.includes(cls) && ['experimental', 'unverified'].includes(s.status))) continue;
      over.push(cls); if (!flag || x.value > flag.value) flag = { cls, value: x.value, alternative: x.alternative }; }
    sites.push({ i, window, word: pathWord[i], classes, over, flag });
  }
  return { path: P, pathWord, sites };
}

/**
 * The correct reading closest to what was heard, for an ayah with stops inside it: at each stop the word takes its waqf form
 * and the next one its starting form, both from the model's own reference (model.reference.words), wherever that makes the
 * take likelier. words: the reference's words; stops: words after which a silence was heard. Returns { units, words }.
 */
export function reading(head, words, stops) {
  const form = (w, start, end) => words[w].forms.find(f => f.start === start && f.end === end && !f.crossAyah && !f.wajh && f.mode === (end === 'waqf' ? 'sukun' : 'plain'))?.units;
  const build = at => { const units = [], of = []; words.forEach((w, i) => {
    if (i) { units.push(BAR); of.push(i - 1); }
    const opens = !i || at.includes(i - 1), closes = i === words.length - 1 || at.includes(i), u = opens === !i && closes === (i === words.length - 1) ? w.units : form(i, opens ? 'ibtida' : 'wasl', closes ? 'waqf' : 'wasl') ?? w.units;
    units.push(...u); for (const _ of u) of.push(i); }); return { units, words: of }; };
  const fit = at => scorer(head, build(at).units.filter(u => u !== BAR), false, true).whole;
  let kept = [], best = stops.length ? fit([]) : 0; for (const s of stops) { const v = fit([...kept, s]); if (v > best) { best = v; kept = [...kept, s]; } }
  return { ...build(kept), stops: kept };
}
