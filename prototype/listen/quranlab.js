// The vowel check, on Quran Lab's TajweedFormer (SDK 4, its hosted loader). Loaded only when the reader has switched it on.
// A finished ayah goes through the model in the background; the feedback engine (feedback.js) then compares the take with it.
// Shown: only a vowel heard as another vowel. Letters and lengths are left out because, on ordinary readers whose recitation was
// accepted as correct, they flag accent (1 word in 7) and not memory; a changed vowel is wrongly flagged in about 1 word in 65.
const SHOW = ['vowel_sub'], HEADS = ['log_probs', 'inter1_log_probs'], WAITING = 2; // ayat allowed to queue on a slow device
const SIGN = { 31: '\u064e', 32: '\u0650', 33: '\u064f', 34: '\u064e\u0627', 35: '\u0650\u064a', 36: '\u064f\u0648' };
export const lab = { state: 'off', part: 0, client: null, checked: 0 }; // checked: ayat the check has really read; off | loading | ready | slow (paused for this visit) | failed
let model, worker, opening, queue = [], busy = false, behind = 0, n = 0; const tell = s => { lab.state = s; lab.onState?.(s); };

const loader = () => globalThis.QuranLab ?? new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://web.quranlab.ai/4/loader.js'; s.crossOrigin = 'anonymous'; s.onload = () => ok(globalThis.QuranLab); s.onerror = () => { s.remove(); no(Error('the loader did not load')); }; document.head.append(s); });
export const start = key => opening ??= (async () => {
  try {
    tell('loading'); const { TajweedClient } = await loader(); lab.client ??= await TajweedClient.create({ key });
    await lab.client.prefetch({ onProgress: p => { lab.part = p.bytesDone / p.bytesTotal; lab.onState?.('loading'); } }); model = await lab.client.model();
    if (!model.calibration || !model.reference) throw Error('this model has no calibration or reference'); // then nothing may be judged
    await model.reference.fetch(); worker = new Worker(new URL('feedback-worker.js', import.meta.url), { type: 'module' }); behind = 0; tell('ready');
  } catch (e) { console.warn('vowel check:', e?.code ?? '', e); opening = null; tell('failed'); }
})();
export function rest() { queue = []; } // the reader left: what is still waiting no longer matters

/** One ayah. words: how many the page has. Resolves with the vowels to look at: [{ word, was, heard }], or [] when it cannot say. */
export const listenTo = take => new Promise(done => { if (lab.state !== 'ready') return done([]); queue.push({ ...take, done }); if (queue.length > WAITING) { queue.shift().done([]); late(); } next(); });
const late = () => { if (++behind >= 2) { queue.splice(0).forEach(q => q.done([])); tell('slow'); } }; // following the reader comes first
async function next() {
  if (busy || !queue.length) return; busy = true; const q = queue.shift(), [s, a] = q.k.split(':').map(Number), t = performance.now(); let out = [];
  try {
    const ref = await model.reference.words(s, a), plain = await model.reference.units(s, a); if (ref.length !== q.words) throw Error(`${q.k}: ${ref.length} words, the page has ${q.words}`);
    const context = model.defaultContext, session = await model.listen({ from: q.pcm, pace: 'fast', heads: HEADS, context }); for await (const _ of session.chunks); // finish() before the last chunk would cut the take short
    const h = await session.finish(); session.reportRecited(s, a, a);
    const heads = Object.fromEntries(HEADS.map(x => { const { frames, classes, values } = h.get(x); return [x, { frames, classes, values }]; })); if (heads.log_probs.frames < q.pcm.length / 640 - 25) throw Error('the take ended early');
    const r = await new Promise((ok, no) => { const id = ++n; worker.onerror = () => no(Error('worker')); worker.onmessage = ({ data: m }) => m.id === id && (m.error ? no(Error(m.error)) : ok(m.sites)); worker.postMessage({ id, heads, ref, plain, stops: q.stops, calibration: model.calibration.text, context }); });
    const write = u => u.map(x => SIGN[x] ?? model.tokens.name(x)).join('');
    out = r.filter(x => SHOW.includes(x.cls)).map(x => ({ word: x.word, was: write(x.was), heard: write(x.heard) }));
    lab.checked++; if ((performance.now() - t) / 1000 > q.pcm.length / 16000) late(); else behind = 0;
  } catch (e) { if (e?.code !== 'cancelled') console.warn('vowel check:', e?.code ?? '', e?.message ?? e); }
  busy = false; q.done(out); next();
}
