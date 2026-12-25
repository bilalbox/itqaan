import fs from 'node:fs'; import {text,f32} from './follow.mjs'; const R=new URL('../../../', import.meta.url).pathname;
const { Follower } = await import(R+'src/listen/follower.ts'), { judge } = await import(R+'src/listen/judge.ts');
const D=import.meta.dirname, meta=JSON.parse(fs.readFileSync(D+'/out/meta.json')), cal=JSON.parse(meta.cal);
for(const f of fs.readdirSync(D+'/out').filter(f=>f!=='meta.json')){ const r=JSON.parse(fs.readFileSync(D+'/out/'+f)),A=f32(r.A),B=f32(r.B),n=f.match(/_(\d+)\./),ks=n?[`2:${+n[1]}`]:f==='turn.json'?['2:61','2:62','2:63']:['2:59','2:60','2:61'];
 const {words,id}=text(ks),F=new Follower(words,[]); if(f==='turn.json')F.seek(40,0); const ev=[...F.push(A),...F.end()].filter(Boolean);
 // cut at ayah ends, as the app will
 let from=0; for(let q=0;q<ev.length;q++){ const e=ev[q],nx=ev[q+1]; if(!(words[e.i+1]?.a??true)&&nx)continue; const cutAt=nx?Math.min(nx.t0,e.t1+12):r.frames, h=v=>({values:v.slice(from*38,cutAt*38),frames:cutAt-from,classes:38}); const part=ev.slice(ev.findIndex(x=>x.t0>=from),q+1);
  const t=performance.now(),s=judge({heads:{log_probs:h(A),inter1_log_probs:h(B)},heard:part,words,swaps:[],calibration:cal,context:meta.ctx,show:cal.classes}); console.log(f.padEnd(22),id[part[0].i],'..',id[e.i],part.length+'w',((performance.now()-t)|0)+'ms',s.map(x=>x.type+(x.cls?':'+x.cls:'')+' '+id[x.i]+(x.cls?' '+x.was.map(u=>meta.tokens[u]).join('')+'>'+x.heard.map(u=>meta.tokens[u]).join(''):'')).join(' | ')||'-'); from=cutAt; } }
