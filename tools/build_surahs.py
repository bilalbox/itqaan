# /// script
# dependencies = ["numpy"]
# ///
"""Makes the recordings that are played, a whole sura each, small enough to be kept on a phone, and says where each ayah begins.
The recordings are mp3quran.net's, and are written, in pieces, to tools/cache/surahs/{qari}/pieces, from where they are put online; they are not in the
repository. mp3quran.net says to within a second or two where an ayah begins. Just where is found by laying EveryAyah's
recording of it over the sura there, which the word timings were made for. It is the same recitation, taken from its tape a little faster or slower: how much is
found for each sura.
Run after build_timings.py: uv run tools/build_surahs.py akhdar"""
import json, os, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
os.environ['OMP_NUM_THREADS'] = '1'
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.path.join(os.path.dirname(HERE), 'public', 'data')
# the suras, their number at mp3quran.net, and the ayat
QARIS = {
    'akhdar': ('https://cdn.mp3quran.net/audio/ibrahim-akhdar/r1', 1, 'Ibrahim_Akhdar_32kbps'),
    'husary': ('https://cdn.mp3quran.net/audio/mahmoud-husary/r1', 118, 'Husary_64kbps'),
    'hudhaify': ('https://cdn.mp3quran.net/audio/ali-hudhaifi/r1', 74, 'Hudhaify_64kbps'),
    'shuraim': ('https://cdn.mp3quran.net/audio/saud-shuraim/r1', 31, 'Saood_ash-Shuraym_64kbps'),
    'saber': ('https://cdn.mp3quran.net/audio/saber-abdulhakam/r6', 326, None), # with qasr al-munfasil; not at EveryAyah
}
def ayah_url(at, s, a):
    www = 'www.' if at.startswith('Saood') and (s, a) == (4, 31) else '' # as in src/lib/qaris.ts
    return f'https://{www}everyayah.com/data/{at}/{s:03}{a:03}.mp3'
PIECE = 1_000_000 # bytes: a download that is cut off goes on from the last whole one
RATE, HOP = 8000, 80 # 10 ms
AT_ONCE = 6
FETCH = 4
NEAR = 300 # 3 s
OPENING = 500 # 5 s

def fetch(files):
    """Each [url, path] that is not there yet, several at a time. What comes is only called by its name once it is whole."""
    files = [(url, to) for url, to in files if not os.path.exists(to)]
    if not files: return
    ask = ''.join(f'url = "{url}"\noutput = "{to}.part"\n' for url, to in files)
    subprocess.run(['curl', '-sS', '--fail', '--retry', '4', '-Z', '--parallel-max', str(FETCH), '-K', '-'], input=ask, text=True, check=True)
    for _, to in files: os.rename(f'{to}.part', to)

def shape(path):
    """How loud it is, every 10 ms, in log."""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-map', '0:a', '-ac', '1', '-ar', str(RATE), '-f', 's16le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.int16).astype(np.float32); x = x[:len(x)//HOP*HOP].reshape(-1, HOP)
    return np.log(30 + np.sqrt((x*x).mean(1))) # 30: digital silence is not unlike a quiet room

def lay(part, whole, lo, hi):
    """Where in whole[lo:hi] the part lies best, and how alike they are there, -1 to 1."""
    lo = max(0, lo); w = whole[lo:hi+len(part)]
    if len(w) < len(part): w = np.pad(w, (0, len(part)-len(w)), constant_values=whole.min())
    n = len(part); p = part - part.mean(); size = 1 << int(np.ceil(np.log2(len(w)+n)))
    xy = np.fft.irfft(np.fft.rfft(w, size) * np.conj(np.fft.rfft(p, size)), size)[:len(w)-n+1]
    s, s2 = np.cumsum(np.r_[0, w.astype(np.float64)]), np.cumsum(np.r_[0, w.astype(np.float64)**2])
    spread = np.sqrt(np.maximum((s2[n:]-s2[:-n]) - (s[n:]-s[:-n])**2/n, 1e-9)) * np.sqrt((p*p).sum() + 1e-9)
    like = xy / spread; i = int(like.argmax())
    return lo + i, float(like[i])

def paced(part, speed):
    n = max(1, round(len(part)*speed))
    return np.interp(np.arange(n)/speed, np.arange(len(part)), part)

def speed_at(part, w, i):
    """How long the sura takes over what takes the ayah's own recording 1, for an ayah found at about i."""
    return max((lay(paced(part, r), w, i-60, i+60)[1], r) for r in np.arange(.985, 1.0151, .0005))[1]
def speeds_of(parts, w, starts):
    """The same for each ayah, from the long ones about it: a sura may have been put together from two tapes. One number where it is the same all along."""
    each = {a: speed_at(parts[a], w, starts[a-1]) for a in parts if 800 < len(parts[a]) < 6000}
    if not each: each = {a: speed_at(parts[a], w, starts[a-1]) for a in sorted(parts, key=lambda a: -len(parts[a]))[:5]}
    near = [float(np.median([each[x] for x in sorted(each, key=lambda x: abs(x-a))[:7]])) for a in parts]
    if max(near) - min(near) < .003: return round(float(np.median(list(each.values()))), 4)
    return [round(x, 4) for x in near]

def softly(w):
    """How far under the voice it is, in dB, every 10 ms."""
    x = np.exp(w); return 20*np.log10(x / np.percentile(x, 95))
def level(soft, i): return soft[max(0, i-3):i+4].max()
def pause_near(soft, i, about):
    """Some of EveryAyah's open with the end of the ayah before: mp3quran.net then has it begin later, and it is moved to the last pause
    before that. Any other is where it should be, and only goes to the quietest moment beside it."""
    if 30 < about - i < 200:
        run = 0; found = None
        for t in range(i, about + 20):
            run = run + 1 if soft[t] < -25 else 0
            if run >= 8: found = t - run//2
        if found: return found
    lo = max(0, i-20); return lo + int(np.convolve(soft[max(0, lo-2):i+23], np.ones(5)/5, 'valid').argmin())

def cut(name, s):
    """Writes a sura's file in pieces; its size."""
    cache = f'{HERE}/cache/surahs/{name}'; os.makedirs(f'{cache}/pieces', exist_ok=True)
    with open(f'{cache}/{s:03}.m4a', 'rb') as f: data = f.read()
    for n in range(0, len(data), PIECE):
        with open(f'{cache}/pieces/{s:03}-{n//PIECE}.m4a', 'wb') as f: f.write(data[n:n+PIECE])
    return len(data)

def sura(job):
    name, s, count = job
    cache = f'{HERE}/cache/surahs/{name}'
    mp3, m4a = f'{cache}/{s:03}.mp3', f'{cache}/{s:03}.m4a'
    if not os.path.exists(m4a):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', mp3, '-map', '0:a', '-map_metadata', '-1', '-ac', '1', '-c:a', 'aac', '-b:a', '32k', '-movflags', '+faststart', m4a + '.part.m4a'], check=True)
        os.rename(m4a + '.part.m4a', m4a)
    w = shape(m4a); at = 0; starts = []; likes = []; odd = []
    parts = {a: shape(f'{cache}/ayat/{s:03}{a:03}.mp3') for a in range(1, count+1)}
    about = {x['ayah']: x['start_time']//10 for x in json.load(open(f'{cache}/{s:03}.json'))}
    soft = softly(w)
    for a in range(1, count+1):
        p = parts[a]; i, like = lay(p, w, about[a] - NEAR, about[a] + NEAR) if a in about else (0, -1)
        if like < .9: # mp3quran.net can be far off: then it is where the one before ends
            on, alike = lay(p, w, at - 200, at + 1000)
            if alike > max(like, .75): i, like = on, alike
        if like < .75: # cut otherwise further on, or at the end of the sura: how it opens says where it begins
            opening = p[:OPENING]; ways = [(at - 200, at + 1000)] + ([(about[a] - NEAR, about[a] + NEAR)] if a in about else [])
            i, like = max([lay(opening, w, lo, hi) for lo, hi in ways], key=lambda x: x[1])
        starts.append(i); at = i + len(p); likes.append(like)
    speeds = speeds_of(parts, w, starts)
    parts = {a: paced(parts[a], speeds[a-1] if isinstance(speeds, list) else speeds) for a in parts}
    for a, p in parts.items(): # again, now that they are as fast
        i = starts[a-1]; found = lay(p, w, i-60, i+60)
        if found[1] < .85: found = max(found, lay(p[:OPENING], w, i-60, i+60), key=lambda x: x[1])
        starts[a-1], likes[a-1] = found
    for a, p in parts.items(): # whether they keep together to the end
        i = starts[a-1]
        n = min(len(p), 300); late = lay(p[-n:], w, i+len(p)-n-40, i+len(p)-n+40)[0] - (i+len(p)-n) if len(p) > 600 else 0
        gap = i - (starts[a-2] + len(parts[a-1])) if a > 1 else 0
        if likes[a-1] < .85 or abs(late) > 12 or not -100 < gap < 400: odd.append((f'{s}:{a}', round(likes[a-1], 2), late, gap))
    # in a mosque that echoes the pauses are not as quiet as in a studio: what is loud is told by those of the sura
    loud = max(-20, np.median([level(soft, i) for i in starts[1:]]) + 8)
    for a, i in enumerate(starts, 1):
        if a == 1 or level(soft, i) <= loud: continue
        to = starts[a-1] = pause_near(soft, i, about.get(a, i))
        print(f'{s}:{a} began on the voice, and is moved by {(to-i)*10} ms' + (', BUT IS STILL ON IT' if level(soft, to) > max(loud, -9) else ''))
    assert starts == sorted(set(starts)), f'{s}: the ayat are not in order'
    return starts, cut(name, s), speeds, odd, len(w) - at

if __name__ == '__main__':
    name = sys.argv[1]; only = [int(x) for x in sys.argv[2:]] or range(1, 115)
    for x in 'ayat', 'pieces': os.makedirs(f'{HERE}/cache/surahs/{name}/{x}', exist_ok=True)
    count = [len(x) for x in json.load(open(f'{DATA}/text.json'))]
    whole, read, ayat = QARIS[name]; cache = f'{HERE}/cache/surahs/{name}'
    fetch([(f'{whole}/{s:03}.mp3', f'{cache}/{s:03}.mp3') for s in only])
    fetch([(f'https://www.mp3quran.net/api/v3/ayat_timing?surah={s}&read={read}', f'{cache}/{s:03}.json') for s in only])
    for s in only: fetch([(ayah_url(ayat, s, a), f'{cache}/ayat/{s:03}{a:03}.mp3') for a in range(1, count[s-1]+1)])
    print('fetched', flush=True)
    with ProcessPoolExecutor(AT_ONCE) as pool: out = list(pool.map(sura, [(name, s, count[s-1]) for s in only]))
    for s, (starts, size, speed, odd, rest) in zip(only, out):
        if odd or not 0 <= rest < 600: print(s, 'left over at the end, in 10 ms:', rest, 'odd:', odd)
    if len(out) == 114:
        # in 10 ms, as the word timings are; bytes: of each sura's file; speeds: see speeds_of
        json.dump({'piece': PIECE, 'bytes': [x[1] for x in out], 'speeds': [x[2] for x in out], 'starts': [x[0] for x in out]}, open(f'{DATA}/{name}/surahs.json', 'w'), separators=(',', ':'))
    print(name, len(out), 'suras,', sum(x[1] for x in out)//1_000_000, 'MB')
