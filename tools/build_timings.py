# /// script
# dependencies = ["pyarrow"]
# ///
"""Builds public/data/{qari}: when each word of an ayah begins and ends in a recording, one file for each page.
From Quran Lab's dataset (CC BY 4.0), counted against the words of our own pages. Run after build_data.py: uv run tools/build_timings.py"""
import json, os, urllib.request
import pyarrow.parquet as pq

HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.path.join(os.path.dirname(HERE), 'public', 'data')
SOURCE = 'https://huggingface.co/datasets/quranlab/quran-audio/resolve/main/{0}/train-00000-of-00001.parquet'
QARIS = {'akhdar': 'ibrahim-al-akhdar', 'husary': 'husary'}
# Where TajweedFormer hears a word begin more than a second from where the dataset has it, of the ayat listened to: [word, begins, ends], in ms.
# Not for a word that begins with a long nn or mm, or for the letters that open a sura: those it hears late.
FIX = {
    ('akhdar', '5:75'): [[16, 23016, 23496]], ('akhdar', '6:60'): [[8, 11796, 13236]], ('akhdar', '22:11'): [[15, 25796, 26556]],
    ('akhdar', '21:87'): [[7, 8756, 8916], [8, 9916, 10796], [9, 10876, 11676]], ('akhdar', '66:5'): [[9, 18236, 21156], [10, 22376, 27656]],
    ('husary', '2:23'): [[4, 7470, 8790]], ('husary', '2:125'): [[12, 26090, 27770]], ('husary', '2:255'): [[40, 47810, 48290]],
    ('husary', '2:262'): [[21, 37650, 38170]], ('husary', '3:153'): [[20, 39090, 41050]], ('husary', '6:44'): [[14, 20710, 21630]],
    ('husary', '6:165'): [[13, 36230, 38310]], ('husary', '9:66'): [[9, 17310, 20110]], ('husary', '20:14'): [[4, 6790, 8030]],
    ('husary', '20:98'): [[5, 9870, 11110]], ('husary', '27:56'): [[12, 21350, 23030]], ('husary', '46:30'): [[2, 5230, 6550]],
}
# The dataset counts one word more here than is said as one on our pages: which of its words is the second part of the one before
SPLIT = {'2:181': 3, '8:6': 4, '13:37': 8, '37:130': 3, '12:1': 1, '15:1': 1}

def clean(k, n, segments, fix):
    """[begins, ends] of each of the n words, in ms, in order."""
    over = max(s['word_end'] for s in segments) > n
    out = [None] * n
    for s in segments:
        lo, hi = s['word_start'], s['word_end']
        if over:
            assert k in SPLIT, (k, n, hi)
            if lo == SPLIT[k]: out[lo-1][1] = s['end_ms']; continue
            if lo > SPLIT[k]: lo -= 1; hi -= 1
        long = (s['end_ms'] - s['start_ms']) / (hi - lo) # words timed together share the time
        for i in range(lo, hi): out[i] = [s['start_ms'] + long*(i-lo), s['start_ms'] + long*(i-lo+1)]
    for i, a, b in fix: out[i] = [a, b]
    for i, x in enumerate(out):
        if x: continue
        # one word is not timed at all: it is what is said before the next
        a, b = (out[i-1][1] if i else 0), out[i+1][0]
        out[i] = [a, max(b, a+10)]
    for i in range(1, n): # a few begin a hair before the word they follow
        out[i][0] = max(out[i][0], out[i-1][0]+10)
        out[i-1][1] = min(out[i-1][1], out[i][0])
    for x in out: x[1] = max(x[1], x[0]+10)
    return out

os.makedirs(f'{HERE}/cache/times', exist_ok=True)
for name, config in QARIS.items():
    f = f'{HERE}/cache/times/{config}.parquet'
    if not os.path.exists(f): urllib.request.urlretrieve(SOURCE.format(config), f)
    rows = {r['verse_key']: r['segments'] for r in pq.read_table(f, columns=['verse_key', 'segments']).to_pylist()}
    assert len(rows) == 6236
    os.makedirs(f'{DATA}/{name}', exist_ok=True)
    for p in range(1, 605):
        v = json.load(open(f'{DATA}/p{p}.json'))['v']
        T = {k: [round(t/10) for x in clean(k, len(v[k]['w']), rows[k], FIX.get((name, k), [])) for t in x] for k in v}
        json.dump(T, open(f'{DATA}/{name}/p{p}.json', 'w'), separators=(',', ':'))
    print(name, sum(os.path.getsize(f'{DATA}/{name}/p{p}.json') for p in range(1, 605))//1000, 'kB')
