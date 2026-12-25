// SPDX-License-Identifier: LicenseRef-NPL-1.3 (LICENSES/NPL-1.3.txt): it follows Quran Lab's documentation.
// runs the vowel check off the page's main thread
import { check, reading } from './feedback.js';
onmessage = ({ data: m }) => {
  try { const x = m.stops.length ? reading(m.heads.log_probs, m.ref, m.stops) : m.plain, r = check({ heads: m.heads, calibration: JSON.parse(m.calibration), context: m.context, units: x.units, words: x.words });
    postMessage({ id: m.id, sites: r.sites.filter(s => s.flag).map(s => ({ word: s.word, was: s.window, heard: s.flag.alternative, cls: s.flag.cls })) }); }
  catch (e) { postMessage({ id: m.id, error: String(e?.message ?? e) }); }
};
