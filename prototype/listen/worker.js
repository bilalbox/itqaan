// Runs the model off the page's main thread. Nothing here talks to a server except to load the model file itself.
import * as ort from './ort.js';
import { Follower, Resampler, fbank, RATE } from './engine.js';
import { Takes } from './takes.js';
const at = f => new URL(f, import.meta.url).href;
ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = { mjs: at('ort-wasm.js'), wasm: at('ort-wasm.wasm') };
let sess, f, rs, busy = false, turn = 0, takes = null, text = [], heard = 0; // takes: only while the vowel check is on; heard: samples so far
async function load(rate) {
  rs = new Resampler(rate); if (sess) return;
  const r = await fetch(at('model.int8.onnx')); if (!r.ok) throw Error(`model ${r.status}`);
  const size = +r.headers.get('content-length') || 18850806, parts = []; let got = 0;
  for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; postMessage({ type: 'load', part: Math.min(1, got / size) }); }
  sess = await ort.InferenceSession.create(await new Blob(parts).arrayBuffer());
}
async function hear(final) {
  const x = fbank(f.buf), T = x.length / 80; if (T < 16) return [];
  const r = await sess.run({ x: new ort.Tensor('float32', x, [1, T, 80]), x_lens: new ort.Tensor('int64', BigInt64Array.of(BigInt(T)), [1]) });
  return [r.log_probs.data, r.log_probs.dims[1], final];
}
async function work() {
  if (busy || !f || !sess || f.fresh < RATE * 0.3) return; busy = true;
  try { const mine = f, now = turn; f.fresh = 0; const n = f.buf.length, a = await hear();
    if (a.length && f === mine && now === turn) { // audio that arrived meanwhile waits for the next round
      const late = f.buf.slice(n); f.buf = f.buf.slice(0, n); const ev = f.decode(...a); takes?.follow(ev); if (late.length) { const w = f.fresh; f.push(late); f.fresh = w; }
      if (ev.length) postMessage({ type: 'heard', ev, turn }); cut(); } }
  catch (e) { postMessage({ type: 'error', message: String(e?.message ?? e) }); }
  busy = false; work();
}
const cut = all => { for (const k of takes?.ready(all) ?? []) postMessage({ type: 'take', ...k }, [k.pcm.buffer]); };
onmessage = async ({ data: m }) => {
  if (m.type === 'start') { try { await load(m.rate); postMessage({ type: 'ready' }); } catch (e) { postMessage({ type: 'error', message: String(e?.message ?? e) }); } }
  if (m.type === 'text') { turn = m.turn; f = new Follower(m.words, m.swaps); f.seek(m.pos); f.at = heard; text = m.words; takes &&= new Takes(text, heard); }
  if (m.type === 'takes') takes = m.on ? new Takes(text, heard) : null;
  if (m.type === 'more') { f?.extend(m.words, m.swaps); text = [...text, ...m.words]; takes?.extend(m.words); }
  if (m.type === 'seek') { turn = m.turn; f?.seek(m.pos); takes?.drop(); }
  if (m.type === 'stop') { cut(true); takes = null; }
  if (m.type === 'audio' && f && sess) { const x = rs.push(m.x); heard += x.length; f.push(x); takes?.push(x); work(); }
};
