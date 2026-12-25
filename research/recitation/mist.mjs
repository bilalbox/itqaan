import fs from 'fs'; import { text, run } from './sim.mjs'; const [r, part, of, cost] = process.argv.slice(2), out = [];
const L = JSON.parse(fs.readFileSync('mk/list.json')).filter(v => v.r === r).filter((_, i) => i % of == part);
for (const v of L) { const b = fs.readFileSync(v.f), x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), full = text([v.k]), tx = { words: full.words.slice(v.a, v.b), swaps: full.swaps.filter(s => s.i >= v.a && s.i + s.n <= v.b).map(s => ({ ...s, i: s.i - v.a })) };
  const { ev, pos } = await run(x, tx, cost ? JSON.parse(cost) : {}); const at = v.i - v.a, flags = ev.filter(e => e.type === 'skip' || e.type === 'swap'), hit = e => e.type === 'skip' ? e.i >= at && e.i < at + v.n : e.i < at + v.n && e.i + e.n > at, listed = tx.swaps.some(s => s.i < at + v.n && s.i + s.n > at);
  const h = flags.filter(hit); out.push({ ...v, listed, hit: h.length > 0, named: h.some(e => e.type === 'swap'), extra: flags.filter(e => !hit(e)).length, words: v.b - v.a, end: pos >= tx.words.length - 1, ev: ev.filter(e => e.type !== 'word') }); }
fs.writeFileSync(`mk/out_${r}_${part}.json`, JSON.stringify(out)); process.exit(0);
