// ordinary readers, streamed; clips labelled correct should raise no flags
import fs from 'fs'; import { load, run } from './sim.mjs'; const [part, of, cost] = process.argv.slice(2), out = [];
for (const v of JSON.parse(fs.readFileSync('ama/lab.json')).filter((_, i) => i % of == part)) { let x; try { x = load(`ama/${v.i}.wav`); } catch { continue; } if (x.length < 8000) continue;
  const words = v.t.split(/\s+/).filter(w => /[ء-ي]/.test(w)).map((t, i) => ({ t, a: !i })), { ev, pos } = await run(x, { words, swaps: [] }, cost ? JSON.parse(cost) : {});
  out.push({ ...v, n: words.length, pos, got: new Set(ev.filter(e => e.type === 'word').map(e => e.i)).size, flags: ev.filter(e => e.type === 'skip').map(e => words[e.i].t) }); }
fs.writeFileSync(`ama/out_${part}.json`, JSON.stringify(out)); process.exit(0);
