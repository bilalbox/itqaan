import { createRequire } from 'node:module'; import fs from 'node:fs';
const P=new URL('../../../', import.meta.url).pathname, { chromium } = createRequire(P)('@playwright/test');
const key = fs.readFileSync(P+'.env.development.local','utf8').match(/VITE_QURANLAB_KEY=["']?([\w-]+)/)[1];
const out = process.argv[2], files = process.argv.slice(3);
const b = await chromium.launchPersistentContext(P+'node_modules/.cache/itqaan-vowels', {}), p = await b.newPage();
p.on('pageerror', e => console.log('ERR', e.message));
await p.goto('http://localhost:4180/privacy/'); await p.addScriptTag({ url: 'https://web.quranlab.ai/4/loader.js' });
const T = Date.now();
const meta = await p.evaluate(async key => { const c = await QuranLab.TajweedClient.create({ key }); const m = window.M = await c.model(); await m.reference.fetch();
  window.b64 = f => { const u = new Uint8Array(f.buffer, f.byteOffset, f.byteLength); let s=''; for (let i=0;i<u.length;i+=32768) s+=String.fromCharCode(...u.subarray(i,i+32768)); return btoa(s); };
  const refs = {}; for (let a=57;a<=66;a++) refs['2:'+a] = { ...(await m.reference.units(2,a)), full: await m.reference.words(2,a), cross: await m.reference.crossAyah(2,a) };
  return { v: m.version, sha: m.calibration.sha256, cal: m.calibration.text, ctx: m.defaultContext, chunkMs: m.chunkMs(), heads: m.heads.map(h=>[h.name,h.kind,h.frameMs,h.classes]), tokens: Array.from({length:38},(_,i)=>m.tokens.name(i)), refs }; }, key);
fs.writeFileSync(out+'/meta.json', JSON.stringify(meta)); console.log('ready', (Date.now()-T)/1000, meta.v, meta.ctx, meta.chunkMs, meta.heads.map(h=>h.join('/')).join(' '));
for (const f of files) { const wav = fs.readFileSync(f), n = f.split('/').pop().replace('.wav','');
  const r = await p.evaluate(async w => { const u = Uint8Array.from(atob(w), c=>c.charCodeAt(0)); const x = (await new OfflineAudioContext(1,16000,16000).decodeAudioData(u.buffer)).getChannelData(0).slice(); const pcm = new Float32Array(x.length+32000); pcm.set(x);
    const t = performance.now(), H=['log_probs','inter1_log_probs'], s = M.session({ heads: H }), cs = [];
    const rd = (async()=>{ for await (const c of s.chunks) { const h=c.heads.get('log_probs'); cs.push({ f:c.firstFrame, n:h.frames, sp:c.speech, v:h.values.slice() }); } })();
    for (let i=0;i<pcm.length;i+=4000) s.push(pcm.slice(i,i+4000)); const h = await s.finish(); await rd; const ms = performance.now()-t;
    const A=h.get('log_probs'), B=h.get('inter1_log_probs'); let d=0, m=0; for (const c of cs) for (let i=0;i<c.v.length;i++) { const q=A.values[c.f*38+i]; if (q===undefined) m++; else if (isFinite(q)) d=Math.max(d,Math.abs(q-c.v[i])); }
    return { sec: pcm.length/16000, ms, diff:d, miss:m, chunks: cs.map(c=>[c.f,c.n,c.sp]), frames:A.frames, A:b64(A.values), B:b64(B.values), text: h.decoded().text }; }, wav.toString('base64'));
  fs.writeFileSync(`${out}/${n}.json`, JSON.stringify(r)); console.log(n, r.sec.toFixed(1)+'s', (r.ms/r.sec/10).toFixed(1)+'%', 'frames', r.frames, 'chunk-vs-whole', r.diff, r.miss, r.chunks.length); }
await b.close();
