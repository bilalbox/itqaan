import fs from 'node:fs'; const R=new URL('../../../', import.meta.url).pathname,D=import.meta.dirname;
const {Follower}=await import(R+'src/listen/follower.ts'),{judge}=await import(R+'src/listen/judge.ts'),{spoken}=await import(R+'src/listen/spoken.ts');
const meta=JSON.parse(fs.readFileSync(D+'/out/meta.json')),cal=JSON.parse(meta.cal),{refs,pages}=JSON.parse(fs.readFileSync(D+'/amao/refs.json'));
const f32=b=>new Float32Array(new Uint8Array(Buffer.from(b,'base64')).buffer);
const clips=fs.readdirSync(D+'/amao').filter(f=>/^\d/.test(f)).map(f=>JSON.parse(fs.readFileSync(D+'/amao/'+f))).map(c=>({...c,h:{log_probs:{values:f32(c.A),frames:c.frames,classes:38},inter1_log_probs:{values:f32(c.B),frames:c.frames,classes:38}}}));
let seed=7;const rnd=n=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed%n};
const run=(c,say,margin)=>{const words=say.map((s,i)=>({say:s,a:!i})),F=new Follower(words,[]),heard=[];for(let o=0;o<c.h.log_probs.values.length;o+=8*38)heard.push(...F.push(c.h.log_probs.values.slice(o,o+8*38)));heard.push(...F.end());return{heard,slips:judge({heads:c.h,heard,words,swaps:[],calibration:cal,context:meta.ctx,show:cal.classes,margin})}};
const sets={correct:clips.filter(c=>c.l==='correct'),incorrect:clips.filter(c=>c.l!=='correct')};
for(const [n,cs] of Object.entries(sets)){let w=0,h=0;const by={},ex=[];const sk={3:0,6:0,9:0,12:0};
 for(const c of cs){const say=spoken(refs[c.k],pages[c.k]);w+=say.length;const r=run(c,say,{skip:3,swap:3});h+=new Set(r.heard.map(e=>e.i)).size;const seen={};for(const s of r.slips){const k=s.cls??s.type;(seen[k]??=new Set()).add(s.i);if(n==='correct'&&(s.type==='skip'||s.cls==='cons_del'||s.cls?.startsWith('vowel')))ex.push(`${c.k}/${s.i} ${k} ${s.was?.map(u=>meta.tokens[u]).join('')??''}>${s.heard?.map(u=>meta.tokens[u]).join('')??''}`)}for(const k in seen)by[k]=(by[k]??0)+seen[k].size;
  for(const m in sk)sk[m]+=run(c,say,{skip:+m,swap:3}).slips.filter(s=>s.type==='skip').length}
 console.log(n,'clips',cs.length,'words',w,'followed',(100*h/w).toFixed(1)+'%','| % words flagged:',Object.entries(by).map(([k,v])=>`${k} ${(100*v/w).toFixed(1)}`).join(', '),'| skip by margin',JSON.stringify(sk));if(ex.length)console.log('  ',ex.join(' ; '))}
// planted: the text is given an extra word (the reader "left it out"), or a consonant or vowel changed
const cs=sets.correct.filter(c=>pages[c.k].length>=3);const pl={skip:[0,0],cons_del:[0,0],vowel:[0,0],ending:[0,0]};
for(const c of cs)for(let z=0;z<4;z++){const say=spoken(refs[c.k],pages[c.k]),at=1+rnd(say.length-1),o=say[(at+1+rnd(say.length-1))%say.length];if(o.mid.join()!==say[at].mid.join()&&o.mid.join()!==say[at-1].mid.join()){const s=[...say.slice(0,at),o,...say.slice(at)];pl.skip[1]++;if(run(c,s,{skip:6,swap:3}).slips.some(x=>x.type==='skip'&&Math.abs(x.i-at)<=1))pl.skip[0]++}
 const i=1+rnd(say.length-1),ch=f=>Object.fromEntries(Object.entries(say[i]).map(([k,u])=>[k,f([...u])])),t=2+rnd(28);{const s=[...say];s[i]=ch(u=>{u.splice(2,0,t);return u});pl.cons_del[1]++;if(run(c,s,{skip:6,swap:3}).slips.some(x=>x.i===i&&x.cls==='cons_del'))pl.cons_del[0]++}
 {const e=1+rnd(Math.max(1,say.length-2)),u=say[e].mid;if(e<say.length-1&&u.at(-1)<31){const s=[...say];s[e]={...say[e],mid:[...u,31],start:[...say[e].start,31]};pl.ending[1]++;if(run(c,s,{skip:6,swap:3}).slips.some(x=>x.i===e&&x.cls==='vowel_del'))pl.ending[0]++}}
 {const v=say[i].mid.findIndex(u=>u>=31&&u<=33);if(v>=0&&v<say[i].mid.length-1){const nv=31+(say[i].mid[v]-31+1+rnd(2))%3,s=[...say];s[i]=ch(u=>{u[v]=nv;return u});pl.vowel[1]++;if(run(c,s,{skip:6,swap:3}).slips.some(x=>x.i===i&&x.cls==='vowel_sub'))pl.vowel[0]++}}}
console.log('planted, caught',Object.entries(pl).map(([k,[a,b]])=>`${k} ${a}/${b}`).join(', '));
