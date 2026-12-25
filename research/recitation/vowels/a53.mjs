// plays a real recitation against a virtual clock where every pass costs k times what it costs in this laptop's browser
import { load, text, infer } from './sim.mjs'; import { Follower, fbank } from '/home/bilal/mycode/itqaan/prototype/listen/engine.js';
const [k, cached] = process.argv.slice(2).map(Number), R = 16000, tx = text(['2:58', '2:59', '2:60', '2:61']), x = load('../slips.wav'), f = new Follower(tx.words, tx.swaps); f.seek(20);
const total = s => 32 + 34.5 * s; // ms in Chrome on this laptop, sound features + model, fitted to 2, 6 and 12 s
let t = performance.now(); for (let i = 0; i < 6; i++) fbank(x.slice(0, R * 6)); const fbS = (performance.now() - t) / 36; // features, ms per second of audio
let v = 0.3, fed = 0, busy = 0; const at = {}, lens = [], cost = [], END = Math.min(30, x.length / R);
while (v < END) { const to = Math.min(x.length, Math.floor(v * R)); f.push(x.subarray(fed, to)); const fresh = (to - fed) / R; fed = to; const s = f.buf.length / R; lens.push(s);
  const [lp, T] = await infer(f.buf); const d0 = performance.now(), ev = T ? f.decode(lp, T) : [], dec = performance.now() - d0;
  const c = k * (total(s) - (cached ? fbS * (s - fresh) : 0) + dec) / 1000; busy += c; cost.push(c); const done = v + c; for (const e of ev) at[e.type + (e.i ?? '')] ??= done; v = Math.max(done, v + 0.3); }
const m = a => a.reduce((x, y) => x + y, 0) / a.length;
console.log(JSON.stringify({ k, cached: !!cached, fbankMsPerSec: +fbS.toFixed(1), window: +m(lens).toFixed(1), pass: +m(cost).toFixed(2), busyPct: Math.round(100 * busy / v), at })); process.exit(0);
