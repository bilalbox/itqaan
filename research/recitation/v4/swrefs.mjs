import { createRequire } from 'node:module'; import fs from 'node:fs';
const P=new URL('../../../', import.meta.url).pathname, D=import.meta.dirname, { chromium } = createRequire(P)('@playwright/test');
const {rivals}=await import(P+'src/listen/swaps.ts');
const key = fs.readFileSync(P+'.env.development.local','utf8').match(/VITE_QURANLAB_KEY=["']?([\w-]+)/)[1];
const v={},pg={};for(let p=1;p<=604;p++){const d=JSON.parse(fs.readFileSync(P+`public/data/p${p}.json`));for(const k in d.v){v[k]=d.v[k];pg[k]=d.v[k].w.map(w=>w.t)}}
const own=new Set(['2:57','2:58','2:59','2:60','2:61','2:62','2:63',...Object.keys(JSON.parse(fs.readFileSync(D+'/amao/refs.json')).pages)]);const need=new Set(own),rv={};
for(const k of own){rv[k]=rivals(v[k],0);for(const r of rv[k])for(const a of r.alts)need.add(a.k)}
const b=await chromium.launchPersistentContext('/tmp/claude-1000/s/365769378042/scratchpad/prof2',{}),p=await b.newPage();await p.goto('http://localhost:4180/privacy/');await p.addScriptTag({url:'https://web.quranlab.ai/4/loader.js'});
const refs=await p.evaluate(async([key,ks])=>{const c=await QuranLab.TajweedClient.create({key});const M=await c.model();await M.reference.fetch();const o={};for(const k of ks){const[s,a]=k.split(':').map(Number);o[k]=(await M.reference.words(s,a)).map(({units,forms,stoppableAfter})=>({units,forms,stoppableAfter}))}return o},[key,[...need]]);
fs.writeFileSync(D+'/sw.json',JSON.stringify({refs,rv,pages:Object.fromEntries([...need].map(k=>[k,pg[k]]))}));console.log('ayat',own.size,'with rivals',Object.values(rv).filter(x=>x.length).length,'refs',need.size);await b.close();
