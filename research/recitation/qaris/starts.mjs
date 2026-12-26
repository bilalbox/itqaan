// runs the app's own Listener with the real model over recordings, faster than real time
import { createRequire } from 'node:module'; import fs from 'node:fs';
const P=new URL('../../../', import.meta.url).pathname, { chromium } = createRequire(P)('@playwright/test');
const [,, dir, out, filter=''] = process.argv;
const files = fs.readdirSync(dir).filter(f=>/\.(mp3|wav)$/.test(f)&&new RegExp(filter).test(f)).sort((a,b)=>fs.statSync(dir+'/'+b).size-fs.statSync(dir+'/'+a).size), TABS=8, VARS=(process.argv[5]??'0.7').split(',');
const b = await chromium.launchPersistentContext(P+'node_modules/.cache/itqaan-listen', {});
const res=[], queue=files.flatMap(f=>VARS.map(v=>[f,v]));
const tab = async (v) => { const p = await b.newPage();
p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => m.type()!=='debug'&&/^listen/.test(m.text())&&console.log('LOG',m.text()));
let left=1; await p.route('**/src/listen/listener.ts*', async rt=>{ const x=await rt.fetch(); const t=await x.text(); if(!/const PAUSE = [\d.]+/.test(t)) throw 'no PAUSE'; await rt.fulfill({response:x, body:t.replace(/const PAUSE = [\d.]+/,'const PAUSE = '+v).replace(/const part = \{/,'const part = { lead: from, lo,').replace('const LEAD = 12','const LEAD = '+(process.env.LEAD??12))}); });
await p.goto('http://localhost:4180/privacy/');
const load = () => p.evaluate(async () => {
  const L = await import('/src/listen/listener.ts'), M = await import('/src/listen/model.svelte.ts');
  await M.openModel(()=>{}); window.L=L; window.PACE=35; window.M=M;
  const idx = window.pages = {};
  for (let q=0;q<604;q+=20) await Promise.all(Array.from({length:20},(_,i)=>q+i+1).filter(x=>x<=604).map(async n=>{ const d=await (await fetch(`/data/p${n}.json`)).json(); for (const k in d.v) idx[k]=[n,d.v[k]]; }));
});
await load().catch(async()=>{ await p.waitForLoadState(); await load(); });
for (;;) { const at=queue.findIndex(q=>q[1]===v); if(at<0) break; const [[f]]=queue.splice(at,1);
  const m = f.match(/(\d{3})(\d{3})\./); const k = `${+m[1]}:${+m[2]}`;
  const r = await p.evaluate(async ([w,k]) => {
    const u = Uint8Array.from(atob(w), c=>c.charCodeAt(0));
    const x0 = (await new OfflineAudioContext(1,16000,16000).decodeAudioData(u.buffer)).getChannelData(0);
    const x = new Float32Array(x0.length+32000); x.set(x0);
    const page = pages[k][1].w.map((w,i)=>({t:w.t,a:i===0,k}));
    const text = await M.voice(page, [], async()=>[]);
    let cur=null; const opened=[]; const ev=[], takes=[], T0=performance.now(); let pushed=0;
    const l = new L.Listener({ rate:16000, open:()=>{ const s=M.openSession(16000), me=cur={sam:0,fr:0,on:true}; opened.push(me); return { push(x){me.first??=x.slice(0,400);me.sam+=x.length;s.push(x)}, chunks:{async *[Symbol.asyncIterator](){for await(const c of s.chunks){me.fr+=c.heads.get('log_probs')?.frames??0; yield c;}}}, finish(){me.on=false;return s.finish()}, cancel(){me.on=false;return s.cancel()}, reportRecited(){} }; },
      judge: async t => { takes.push({lead:t.lead,lo:t.lo,first:null,n:t.heard.length,a:t.heard[0].i,z:t.heard.at(-1).i,paused:t.paused,stray:t.stray,strays:t.heard.filter(h=>h.stray).length,heard:t.heard.map(h=>[h.i,h.t0,h.t1,h.stray?1:0]),from:t.from,frames:t.heads.log_probs.frames,top:Array.from({length:t.heads.log_probs.frames},(_,f)=>{const v=t.heads.log_probs.values.subarray(f*38,f*38+38);return v.indexOf(Math.max(...v))})}); return M.judgeTake(t); },
      onHeard:e=>ev.push(...e.map(e=>({...e,at:pushed/16000}))), onJudged:e=>ev.push(...e.map(e=>({...e,j:1,at:pushed/16000}))), onSounds:s=>ev.push(...s.map(s=>({type:'sound',...s,at:pushed/16000}))), onLate(){}, onError:e=>ev.push({type:'error',e:String(e)}) });
    l.text(text,0,1);
    for (let i=0;i<x.length;i+=4000){ l.push(x.slice(i,i+4000)); pushed=i+4000; const t=performance.now(); do await new Promise(o=>setTimeout(o,1)); while((!cur?.on || cur.sam-cur.fr*640>32000) && performance.now()-t<20000); if(performance.now()-t>=20000) ev.push({type:'error',e:'stall'}); }
    await l.stop();
    const starts=opened.map(o=>{const q=o.first;if(!q)return null;let j=0;while(q[j]===0&&j<399)j++;for(let i=0;i<x.length-400;i++){let k=j;if(x[i+k]!==q[k])continue;while(k<400&&x[i+k]===q[k])k++;if(k===400)return i}return null});return { starts, sec:x0.length/16000, words:page.length, ev, takes, ms:performance.now()-T0 };
  }, [fs.readFileSync(dir+'/'+f).toString('base64'), k]);
  res.push({f,k,v,...r});
  const heard = new Set(r.ev.filter(e=>e.type==='word').map(e=>e.i));
  const bad = r.ev.filter(e=>e.type!=='word').map(e=>e.type==='sound'?`${e.cls}@${e.w} ${M(e.was)}>${M(e.heard)}`:`${e.type}@${e.i??e.e}`);
  console.log((v+' '+f).padEnd(48), `${heard.size}/${r.words}w`, `${r.sec.toFixed(0)}s`, 'takes', r.takes.map(t=>`${t.a}-${t.z}${t.stray?'~':''}${t.strays?'s'+t.strays:''}`).join(' '), '|', bad.join(' ; ')||'-');
} };
const first = tab(VARS[0]); await new Promise(o=>setTimeout(o,3000)); await Promise.all([first, ...Array.from({length:TABS-1},(_,i)=>tab(VARS[(i+1)%VARS.length]))]);
function M(u){return u.join(',')}
fs.writeFileSync(out, JSON.stringify(res)); await b.close();
