import fs from 'node:fs'; const R=new URL('../../../', import.meta.url).pathname,D=import.meta.dirname;
const {Follower}=await import(R+'src/listen/follower.ts'),{judge}=await import(R+'src/listen/judge.ts'),{spoken}=await import(R+'src/listen/spoken.ts');
const meta=JSON.parse(fs.readFileSync(D+'/out/meta.json')),cal=JSON.parse(meta.cal),{refs,rv,pages}=JSON.parse(fs.readFileSync(D+'/sw.json'));
const f32=b=>new Float32Array(new Uint8Array(Buffer.from(b,'base64')).buffer);const say=k=>spoken(refs[k],pages[k]);
const load=(p,k,l)=>{const c=JSON.parse(fs.readFileSync(p));return{k,l,h:{log_probs:{values:f32(c.A),frames:c.frames,classes:38},inter1_log_probs:{values:f32(c.B),frames:c.frames,classes:38}}}};
const recs=fs.readdirSync(D+'/out').filter(f=>/_2_/.test(f)).map(f=>load(D+'/out/'+f,'2:'+Number(f.slice(-8,-5)),'reciter'));
const clips=fs.readdirSync(D+'/amao').filter(f=>/^\d/.test(f)).map(f=>{const c=JSON.parse(fs.readFileSync(D+'/amao/'+f));return load(D+'/amao/'+f,c.k,c.l)});
const run=(c,s,swaps,margin)=>{const words=s.map((x,i)=>({say:x,a:!i})),F=new Follower(words,swaps),heard=[],v=c.h.log_probs.values;for(let o=0;o<v.length;o+=8*38)heard.push(...F.push(v.slice(o,o+8*38)));heard.push(...F.end());return heard.length?judge({heads:c.h,heard,words,swaps,calibration:cal,context:meta.ctx,margin:{skip:6,swap:margin}}):[]};
const alts=r=>r.alts.map(a=>({text:a.text,say:say(a.k).slice(a.at,a.at+a.n)}));
for(const [name,cs] of [['reciters',recs],['ordinary correct',clips.filter(c=>c.l==='correct')]]){for(const m of [0,3,6]){let places=0,wrong=0,pl=0,got=0;const ex=[],miss=[];
 for(const c of cs){const rs=rv[c.k];if(!rs?.length)continue;const s=say(c.k);const sw=rs.map(r=>({i:r.i,n:r.n,alts:alts(r)}));places+=sw.length;for(const x of run(c,s,sw,m))if(x.type==='swap'){wrong++;ex.push(c.k+'/'+x.i+' '+x.alt)}
  for(const r of sw)for(const a of r.alts){pl++;const t=[...s.slice(0,r.i),...a.say,...s.slice(r.i+r.n)];const o=run(c,t,[{i:r.i,n:a.say.length,alts:[{text:'own',say:s.slice(r.i,r.i+r.n)}]}],m);if(o.some(x=>x.type==='swap'))got++;else miss.push(c.k+'/'+r.i+' '+a.text+(o.length?' ['+o.map(x=>x.cls??x.type)+']':''))}}
 console.log(name,'margin',m,'places',places,'wrong',wrong,ex.join(' ; '),'| planted',got+'/'+pl,m===3?miss.join(' ; '):'')}}
// for every word of the ordinary readers: offered the nearest other word there is, how often is it wrongly preferred?
{const pool=[];for(const k in refs)say(k).forEach((x,i)=>pool.push({t:pages[k][i],say:x}));
const dist=(a,b)=>{const d=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){let p=d[0];d[0]=i;for(let j=1;j<=b.length;j++){const q=d[j];d[j]=Math.min(d[j]+1,d[j-1]+1,p+(a[i-1]!==b[j-1]));p=q}}return d[b.length]};
for(const [name,cs] of [['reciters',recs],['ordinary',clips.filter(c=>c.l==='correct')]])for(const m of [3,6]){let n=0,w=0,one=0,onew=0,pl=0,got=0;const ex=[];
 for(const c of cs){const s=say(c.k);if(m===3)c.near=s.map(x=>pool.map(p=>({p,d:dist(p.say.mid.filter(u=>u<31),x.mid.filter(u=>u<31))})).filter(o=>o.d>0).sort((a,b)=>a.d-b.d)[0]);
  const sw=c.near.map((o,i)=>({i,n:1,alts:[{text:o.p.t,say:[o.p.say]}]}));n+=s.length;one+=c.near.filter(o=>o.d===1).length;for(const x of run(c,s,sw,m))if(x.type==='swap'){w++;if(c.near[x.i].d===1)onew++;ex.push(pages[c.k][x.i]+'>'+x.alt)}
  if(m===3||m===6)for(let i=0;i<s.length;i++){pl++;const t=[...s];t[i]=c.near[i].p.say;if(run(c,t,[{i,n:1,alts:[{text:'own',say:[s[i]]}]}],m).some(x=>x.type==='swap'))got++}}
 console.log('nearest word,',name,'margin',m,'words',n,'wrongly preferred',w,(100*w/n).toFixed(1)+'%','| one letter apart',onew+'/'+one,'| planted caught',got+'/'+pl,ex.slice(0,8).join(' ; '))}}
