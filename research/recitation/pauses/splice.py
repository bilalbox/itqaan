import json,wave,array,glob,os,sys
S=sys.argv[1]; R=json.load(open(S+'/run/seg.json'))
for f in glob.glob(S+'/scen/*'): os.remove(f)
for r in R:
    h={w[0]:(w[1],w[2]) for t in r['takes'] for w in t['heard']}; 
    w=wave.open(S+'/src2/'+r['f']); x=array.array('h',w.readframes(w.getnframes()))
    N=r['words']; cut=lambda i: int((h[i-1][1]+h[i][0])/2*640)
    def seg(a,b): return x[cut(a):cut(b)]
    q=lambda s: array.array('h',[0]*int(16000*s))
    ok=[i for i in range(6,N-8) if all(j in h for j in range(i-5,i+8)) and all(h[j+1][0]-h[j][1]<=6 for j in range(i-3,i+4)) and h[i][1]-h[i][0]>=8]
    pick=[ok[len(ok)*k//4] for k in (0,1,2,3)] if len(ok)>=4 else ok
    for i in dict.fromkeys(pick):
        a=i-4; z=i+5; half=x[cut(i):cut(i)+(cut(i+1)-cut(i))//2]
        S_={ '1skip-pause-back': seg(a,i)+seg(i+1,i+2)+q(1.5)+seg(i,z),
             '2skip-straightback': seg(a,i)+seg(i+1,i+2)+seg(i,z),
             '3skip-pause-goon': seg(a,i)+seg(i+1,i+3)+q(1.5)+seg(i+3,z),
             '4pause-goon': seg(a,i)+q(1.5)+seg(i,z),
             '5pause-back2': seg(a,i+1)+q(1.5)+seg(i-1,z),
             '6half-restart': seg(a,i)+half+q(.4)+seg(i,z),
             '7half-pause-back1': seg(a,i)+half+q(1.5)+seg(i-1,z) }
        for n,y in S_.items():
            y=q(.4)+y
            o=wave.open(f"{S}/scen/{n}_{r['f'].split('_')[0].split('-')[0]}_{i}_{r['f'][-10:]}",'wb'); o.setnchannels(1);o.setsampwidth(2);o.setframerate(16000);o.writeframes(y.tobytes())
print(len(os.listdir(S+'/scen')))
