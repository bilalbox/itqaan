# /// script
# dependencies = ["numpy", "numba"]
# ///
"""For a qari whose words nobody has timed: writes public/data/{qari}/p*.json and surahs.json, as build_timings.py and build_surahs.py do
for the others. Each ayah of theirs is laid along the same ayah of three qaris who have been timed, sound by sound (dynamic time warping), and
a word begins where the middle one of the three says. How close that comes is in research/recitation/README.md.
Run after build_surahs.py of akhdar, hudhaify and shuraim, whose recordings it reads: uv run tools/build_words.py saber
For a qari who has been timed, it lays the recording of each ayah along the sura in the same way, and adds to surahs.json the words of those that
are not said as they are there (another take, or another beginning): uv run tools/build_words.py husary"""
import json, os, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
import build_surahs as b
import numpy as np
from numba import njit

BY = ['akhdar', 'hudhaify', 'shuraim'] # not al-Husary: his came out further off
RATE, HOP = 16000, .02
WINDOW, BANDS = 512, 32

def pcm(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-map', '0:a', '-ac', '1', '-ar', str(RATE), '-f', 's16le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768

def bands():
    mel = lambda f: 2595*np.log10(1 + f/700)
    p = 700*(10**(np.linspace(mel(80), mel(7000), BANDS+2)/2595) - 1); f = np.arange(WINDOW//2+1)*RATE/WINDOW
    return np.array([np.clip(np.minimum((f-p[i])/(p[i+1]-p[i]), (p[i+2]-f)/(p[i+2]-p[i+1])), 0, None) for i in range(BANDS)])
MEL = bands(); COS = np.cos(np.pi/BANDS*(np.arange(BANDS)+.5)[None]*np.arange(1, 14)[:, None])

def sounds(x):
    """What it sounds like every 20 ms, whoever says it: cepstra against their own usual ones, faint where it is quiet, and how loud it is."""
    x = np.pad(np.append(x[:1], x[1:] - .97*x[:-1]), WINDOW//2); hop = int(RATE*HOP)
    power = np.abs(np.fft.rfft(np.lib.stride_tricks.sliding_window_view(x, WINDOW)[::hop]*np.hamming(WINDOW)))**2
    c = np.log(power@MEL.T + 1e-6)@COS.T; e = np.log(power.sum(1) + 1e-5); top = np.percentile(e, 95); voice = e > top - 6
    c = (c - c[voice].mean(0)) / (c[voice].std(0) + 1e-6)
    c = c / np.maximum(1, np.linalg.norm(c, axis=1, keepdims=True)/3) / (1 + np.exp(-(e - top + 6.5)*1.5))[:, None]
    return np.hstack([c, np.gradient(c, axis=0)*1.5, 2*np.clip((e - top)/2, -4, .5)[:, None]]).astype(np.float32)

@njit(cache=True)
def along(x, y):
    """For each moment of x, the middle of those of y that it goes with; and how unlike they are on the way."""
    n, m = len(x), len(y); D = np.full((n+1, m+1), 1e30, np.float32); S = np.zeros((n+1, m+1), np.int8); D[0, 0] = 0
    for i in range(1, n+1):
        for j in range(1, m+1):
            s = 0.
            for k in range(x.shape[1]): s += (x[i-1, k] - y[j-1, k])**2
            s = s**.5; both, one, other = D[i-1, j-1] + 1.5*s, D[i-1, j] + s + .3, D[i, j-1] + s + .3
            if both <= one and both <= other: D[i, j] = both
            elif one <= other: D[i, j] = one; S[i, j] = 1
            else: D[i, j] = other; S[i, j] = 2
    i, j = n, m; lo = np.full(n, m, np.int32); hi = np.zeros(n, np.int32)
    while i > 0 and j > 0:
        lo[i-1] = min(lo[i-1], j-1); hi[i-1] = max(hi[i-1], j-1); t = S[i, j]
        if t != 2: i -= 1
        if t != 1: j -= 1
    return (lo + hi)/2, D[n, m]/(n+m)

def timed(qari, pages):
    out = {}
    for p in pages: out.update(json.load(open(f'{b.DATA}/{qari}/p{p}.json')))
    return out

def sura(job):
    """When its ayat begin, and in each its words, in 10 ms; and what to look at."""
    name, s, count, only_by = job
    cache = f'{b.HERE}/cache/surahs'; mp3, m4a = f'{cache}/{name}/{s:03}.mp3', f'{cache}/{name}/{s:03}.m4a'
    if not os.path.exists(m4a):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', mp3, '-map', '0:a', '-map_metadata', '-1', '-ac', '1', '-c:a', 'aac', '-b:a', '32k', '-movflags', '+faststart', m4a + '.part.m4a'], check=True)
        os.rename(m4a + '.part.m4a', m4a)
    w = b.shape(m4a); soft = b.softly(w); x = pcm(m4a); odd = []
    about = {t['ayah']: t['start_time']//10 for t in json.load(open(f'{cache}/{name}/{s:03}.json'))}
    starts = [about[a] for a in range(1, count+1)]
    loud = max(-20, np.median([b.level(soft, i) for i in starts[1:]]) + 8) if count > 1 else -20
    for a, i in enumerate(starts, 1):
        if b.level(soft, i) <= loud: continue
        lo, hi = max(0, i-80), i+80; q = [t for t in range(lo, hi) if soft[max(0, t-4):t+5].max() < loud] # the nearest pause
        to = min(q, key=lambda t: abs(t-i)) if q else i
        odd.append((f'{s}:{a}', 'moved' if q else 'ON THE VOICE', (to-i)*10)); starts[a-1] = to
    assert starts == sorted(set(starts)), s
    words = {}
    for a, i in enumerate(starts, 1):
        k = f'{s}:{a}'; end = starts[a] if a < count else len(w)
        mine = sounds(x[i*RATE//100:end*RATE//100]); found = []; far = []; long = []
        for q in only_by:
            y = sounds(pcm(f'{cache}/{q}/ayat/{s:03}{a:03}.mp3')); path, unlike = along(y, mine)
            at = np.clip((np.array(TIMES[q][k])/100/HOP).round().astype(int), 0, len(path)-1)
            found.append(path[at]*HOP*100); far.append(unlike); long.append(len(mine)/len(y))
        found = np.array(found); mid = np.median(found, 0); near = np.sort(abs(found - mid), 0)[1] if len(only_by) > 1 else mid*0
        begins, ends = mid[0::2].round().astype(int), mid[1::2].round().astype(int)
        for n in range(1, len(begins)): begins[n] = max(begins[n], begins[n-1] + 1)
        ends = np.maximum(ends, begins + 1); ends[:-1] = np.minimum(ends[:-1], begins[1:])
        words[k] = np.stack([begins, ends], 1).ravel().tolist()
        unsure = int((near[0::2] > 20).sum())
        if unsure: odd.append((k, 'unsure of', unsure, 'of', len(begins)))
        odd.append((k, '=', round(float(np.median(far)), 3), round(float(np.median(long)), 2)))
    return starts, words, odd

def settle(job):
    """Where ayat begin that have less room than their words take, and those after them: each is laid along the sura together with the one before
    it, and begins at the quietest moment between the last word of that and its own first."""
    name, s, starts, speeds, times = job
    speed = lambda a: speeds[a-1] if isinstance(speeds, list) else speeds
    short = [a for a in range(1, len(starts)) if starts[a] - starts[a-1] < times[f'{s}:{a}'][-1]*speed(a) - 30]
    doubtful = sorted({x for a in short for x in (a, a+1) if x > 1})
    if not doubtful: return {}
    cache = f'{b.HERE}/cache/surahs/{name}'; x = pcm(f'{cache}/{s:03}.m4a'); soft = b.softly(b.shape(f'{cache}/{s:03}.m4a')); out = {}
    for a in doubtful:
        lo = starts[a-2]; hi = starts[a+1] if a+1 < len(starts) else len(x)*100//RATE; last = min(a+1, len(starts))
        files = [sounds(pcm(f'{cache}/ayat/{s:03}{n:03}.mp3')) for n in range(a-1, last+1)]
        path, _ = along(np.vstack(files), sounds(x[lo*RATE//100:hi*RATE//100])); of = lambda i: int(path[min(int(i), len(path)-1)]*HOP*100) + lo
        before = of(times[f'{s}:{a-1}'][-1]/100/HOP); first = of(len(files[0]) + times[f'{s}:{a}'][0]/100/HOP)
        if before - 10 <= starts[a-1] <= first + 10 or first <= before: continue
        out[a] = before + int(np.convolve(soft[before:first+5], np.ones(5)/5, 'valid').argmin()) + 2
    return out

def mend(job):
    """For the ayat of a sura that have a word more than 0.1 s from where its own recording has it: when they are said here, as if at the same speed."""
    name, s, starts, speeds, times = job
    cache = f'{b.HERE}/cache/surahs/{name}'; x = pcm(f'{cache}/{s:03}.m4a'); out = {}
    for a, i in enumerate(starts, 1):
        end = starts[a] if a < len(starts) else len(x)*100//RATE; k = f'{s}:{a}'
        speed = speeds[a-1] if isinstance(speeds, list) else speeds; t = np.array(times[k])
        path, _ = along(sounds(pcm(f'{cache}/ayat/{s:03}{a:03}.mp3')), sounds(x[i*RATE//100:end*RATE//100]))
        at = path[np.clip((t/100/HOP).round().astype(int), 0, len(path)-1)]*HOP*100/speed
        if abs(at - t)[0::2].max() <= 10: continue
        at = np.maximum.accumulate(at.round().astype(int)); at[1::2] = np.maximum(at[1::2], at[0::2] + 1); out[k] = at.tolist()
        for n in range(2, len(at), 2): out[k][n] = max(out[k][n], out[k][n-2] + 1)
    return out

def write(name, out):
    """What the app reads, and the sura files in pieces."""
    for s in out: # what is said before a sura that opens without the basmala is not of its first ayah
        begins = out[s][1][f'{s}:1'][0]
        if begins > 100: out[s][0][0] += begins - 10; out[s][1][f'{s}:1'] = [t - begins + 10 for t in out[s][1][f'{s}:1']]
    os.makedirs(f'{b.DATA}/{name}', exist_ok=True); words = {k: v for s in range(1, 115) for k, v in out[s][1].items()}
    for p in range(1, 605):
        v = json.load(open(f'{b.DATA}/p{p}.json'))['v']
        for k in v: assert len(words[k]) == 2*len(v[k]['w']), k
        json.dump({k: words[k] for k in v}, open(f'{b.DATA}/{name}/p{p}.json', 'w'), separators=(',', ':'))
    size = [b.cut(name, s) for s in range(1, 115)]
    json.dump({'piece': b.PIECE, 'bytes': size, 'speeds': [1]*114, 'starts': [out[s][0] for s in range(1, 115)]}, open(f'{b.DATA}/{name}/surahs.json', 'w'), separators=(',', ':'))
    print(name, sum(size)//1_000_000, 'MB')

TIMES = {q: timed(q, range(1, 605)) for q in BY}
if __name__ == '__main__' and os.path.exists(f'{b.HERE}/cache/surahs/{sys.argv[1]}/ayat'):
    name = sys.argv[1]; table = json.load(open(f'{b.DATA}/{name}/surahs.json')); times = timed(name, range(1, 605)); words = {}
    only = [int(x) for x in sys.argv[2:]] or range(1, 115)
    jobs = [(name, s, table['starts'][s-1], table['speeds'][s-1], times) for s in only]
    with ProcessPoolExecutor(b.AT_ONCE) as pool:
        for (_, s, starts, *_), x in zip(jobs, pool.map(settle, jobs)):
            for a, i in x.items(): print(f'{s}:{a} begins {(i - starts[a-1])/100:+.2f} s from where it was'); starts[a-1] = i
            assert starts == sorted(set(starts)), s
        for x in pool.map(mend, jobs): words.update(x)
    off = {k: max(abs(x - y) for x, y in zip(v[0::2], times[k][0::2])) for k, v in words.items()}
    print(name, len(words), 'ayat timed anew; by over 0.3 s', sum(x > 30 for x in off.values()), 'most, in 10 ms', sorted(off.items(), key=lambda x: -x[1])[:25])
    if len(jobs) == 114 or 'words' in table:
        table['words'] = {k: v for k, v in table.get('words', {}).items() if int(k.split(':')[0]) not in only} | words
        json.dump(table, open(f'{b.DATA}/{name}/surahs.json', 'w'), separators=(',', ':'))
elif __name__ == '__main__':
    name = sys.argv[1]; only = [int(x) for x in sys.argv[2:]] or range(1, 115)
    count = [len(x) for x in json.load(open(f'{b.DATA}/text.json'))]
    jobs = sorted([(name, s, count[s-1], BY) for s in only], key=lambda j: -os.path.getsize(f'{b.HERE}/cache/surahs/{name}/{j[1]:03}.mp3'))
    with ProcessPoolExecutor(b.AT_ONCE) as pool: out = {j[1]: r for j, r in zip(jobs, pool.map(sura, jobs))}
    if len(only) == 114: write(name, out)
    odd = [o for s in only for o in out[s][2]]; each = [o for o in odd if o[1] == '=']
    print('unlike, median', np.median([o[2] for o in each]), 'most:', sorted(each, key=lambda o: -o[2])[:12])
    r = np.median([o[3] for o in each]); print('as long as theirs, median', r, 'longest:', sorted(each, key=lambda o: -o[3])[:12], 'shortest:', sorted(each, key=lambda o: o[3])[:8])
    n = sum(len(v)//2 for s in only for v in out[s][1].values()); print('words', n, 'unsure', sum(o[2] for o in odd if o[1] == 'unsure of'))
    m = [o for o in odd if o[1] in ('moved', 'ON THE VOICE')]; print('starts moved', len([o for o in m if o[1] == 'moved']), 'on the voice', [o for o in m if o[1] != 'moved'][:20])
