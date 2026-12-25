import fs from 'node:fs'; const R=new URL('../../../', import.meta.url).pathname;
const { Follower } = await import(R+'src/listen/follower.ts'), { spoken } = await import(R+'src/listen/spoken.ts');
const D=import.meta.dirname, meta=JSON.parse(fs.readFileSync(D+'/out/meta.json'));
export const f32=b=>{const u=Buffer.from(b,'base64');return new Float32Array(new Uint8Array(u).buffer)};
const pages={}; for(const p of [9,10]) Object.assign(pages,JSON.parse(fs.readFileSync(R+`public/data/p${p}.json`)).v);
export const text=ks=>{const words=[],swaps=[],id=[];for(const k of ks){const v=pages[k],sp=spoken(meta.refs[k].full,v.w.map(w=>w.t));if(!sp)throw k;sp.forEach((say,i)=>{words.push({say,a:!i});id.push(k+'/'+i)})}return{words,swaps,id}};
if (process.argv[1].endsWith('follow.mjs')) for(const f of fs.readdirSync(D+'/out').filter(f=>f!=='meta.json')){ const r=JSON.parse(fs.readFileSync(D+'/out/'+f)),A=f32(r.A), n=f.match(/_(\d+)\./); const ks=n?[`2:${+n[1]}`,...[1,2].map(d=>`2:${+n[1]+d}`)].filter(k=>pages[k]&&meta.refs[k]):f==='turn.json'?['2:61','2:62','2:63']:['2:59','2:60','2:61'];
 const {words,id}=text(ks), F=new Follower(words,[]); if(f==='turn.json'){F.seek(40,0)} const ev=[]; let ms=0,mx=0,lag=[]; for(const [at,c] of r.chunks){const t=performance.now(),e=F.push(A.slice(at*38,(at+c)*38)),d=performance.now()-t;ms+=d;mx=Math.max(mx,d);for(const x of e)lag.push(at+c-x.t1);ev.push(...e)} ev.push(...F.end());
 const seq=ev.map(e=>e.i),odd=[];seq.forEach((x,i)=>{if(i&&x!==seq[i-1]+1)odd.push(id[seq[i-1]]+'>'+id[x])}); lag.sort((a,b)=>a-b);
 console.log(f.padEnd(24),'heard',seq.length,'first',id[seq[0]],'last',id[seq.at(-1)],'jumps',odd.join(' ')||'-','lag',(lag[lag.length>>1]*.04).toFixed(2)+'s',(ms/r.sec/10).toFixed(1)+'% max',mx.toFixed(0)+'ms'); }
