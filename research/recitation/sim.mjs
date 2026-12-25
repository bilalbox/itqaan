// stream a recording through the engine as the app would
import { createRequire } from 'module'; const NATIVE = !process.env.WASM, ort = NATIVE ? createRequire('/tmp/claude-1000/s/517945159370/scratchpad/asr/web/')('onnxruntime-node') : await import('./web/node_modules/onnxruntime-web/dist/ort.wasm.min.mjs'); import fs from 'fs'; import { execFileSync } from 'child_process'; import { Follower, fbank, letters, swapsOf, RATE } from '/home/bilal/mycode/itqaan/prototype/listen/engine.js';
if (!NATIVE) ort.env.wasm.numThreads = 1; const D = '/home/bilal/mycode/itqaan/prototype/data/';
export const sess = await ort.InferenceSession.create(fs.readFileSync('m/model.int8.onnx'), NATIVE ? { intraOpNumThreads: 1, interOpNumThreads: 1 } : {});
export const load = (p, sr = RATE) => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', p, '-ac', '1', '-ar', String(sr), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
export const infer = async x => { const f = fbank(x), T = f.length / 80; if (T < 16) return [null, 0]; const r = await sess.run({ x: new ort.Tensor('float32', f, [1, T, 80]), x_lens: new ort.Tensor('int64', BigInt64Array.of(BigInt(T)), [1]) }); return [r.log_probs.data, r.log_probs.dims[1]]; };
export const cat = xs => { const o = new Float32Array(xs.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of xs) { o.set(x, i); i += x.length; } return o; };
export const ayah = {}; for (const f of fs.readdirSync(D)) if (/^p\d+\.json$/.test(f)) { const d = JSON.parse(fs.readFileSync(D + f)); for (const [k, v] of Object.entries(d.v)) ayah[k] = v; }
export function text(ks) { const words = [], swaps = []; for (const k of ks) { const at = words.length; ayah[k].w.forEach((w, i) => words.push({ t: w.t, a: !i, id: k + '/' + i }));
  swaps.push(...swapsOf(ayah[k], at)); } return { words, swaps }; }
export async function run(x, { words, swaps }, cost, hop = +(process.env.HOP ?? 0.8)) { const f = new Follower(words, swaps, cost), ev = []; let ms = 0, most = 0;
  for (let i = 0; i < x.length; i += hop * RATE) { f.push(x.subarray(i, i + hop * RATE)); const t = performance.now(), [lp, T] = await infer(f.buf); if (!T) continue; const e = f.decode(lp, T); const d = performance.now() - t; ms += d; most = Math.max(most, d); for (const v of e) ev.push({ ...v, t: (i / RATE + hop) }); }
  f.push(new Float32Array(RATE)); const [lp, T] = await infer(f.buf); if (T) ev.push(...f.decode(lp, T, true).map(v => ({ ...v, t: x.length / RATE + 1 }))); return { ev, ms, most, pos: f.pos }; }
