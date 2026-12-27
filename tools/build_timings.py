# /// script
# dependencies = ["pyarrow"]
# ///
"""Builds public/data/{qari}: when each word of an ayah begins and ends in a recording, one file for each page.
From Quran Lab's dataset (CC BY 4.0), counted against the words of our own pages. Run after build_data.py: uv run tools/build_timings.py"""
import json, os, urllib.request
import pyarrow.parquet as pq

HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.path.join(os.path.dirname(HERE), 'public', 'data')
SOURCE = 'https://huggingface.co/datasets/quranlab/quran-audio/resolve/main/{0}/train-00000-of-00001.parquet'
QARIS = {'akhdar': 'ibrahim-al-akhdar', 'husary': 'husary', 'hudhaify': 'ali-al-hudhaify', 'shuraim': 'saud-al-shuraim'}
# These two were timed on the 128 kbps files, and are played from the 64 kbps ones, where the same words come this much earlier, in ms
# (research/recitation/README.md). Not in SAME, whose files are the same bytes in both folders.
EARLIER = {'hudhaify': 52, 'shuraim': 26}
SAME = {
    'hudhaify': {'2:167', '6:52', '23:6', '23:117', '32:29', '40:81'},
    'shuraim': {'1:1', '2:277', '12:25', '12:31', '12:32', '12:50', '12:57', '12:74', '12:75', '12:76', '12:79', '12:81', '34:37', '40:64', '59:4',
                '63:9', '66:9', '78:40', '81:6', '91:14', '91:15'},
}
# Where TajweedFormer hears a word begin more than a second from where the dataset has it, of the ayat listened to: [word, begins, ends], in ms.
# Not for a word that begins with a long nn or mm, or for the letters that open a sura: those it hears late. Nor for words said again after
# a breath, when the dataset has the second time. For al-Hudhaify and al-Shuraim: in the 64 kbps file, with EARLIER already taken off.
# al-Shuraim's 12:76 has no times in the dataset, 78:40 and 91:14 few, and his 12:50, 12:75, 40:64 and 91:15 others than in the file.
FIX = {
    ('akhdar', '5:75'): [[16, 23016, 23496]], ('akhdar', '6:60'): [[8, 11796, 13236]], ('akhdar', '22:11'): [[15, 25796, 26556]],
    ('akhdar', '21:87'): [[7, 8756, 8916], [8, 9916, 10796], [9, 10876, 11676]], ('akhdar', '66:5'): [[9, 18236, 21156], [10, 22376, 27656]],
    ('husary', '2:23'): [[4, 7470, 8790]], ('husary', '2:125'): [[12, 26090, 27770]], ('husary', '2:255'): [[40, 47810, 48290]],
    ('husary', '2:262'): [[21, 37650, 38170]], ('husary', '3:153'): [[20, 39090, 41050]], ('husary', '6:44'): [[14, 20710, 21630]],
    ('husary', '6:165'): [[13, 36230, 38310]], ('husary', '9:66'): [[9, 17310, 20110]], ('husary', '20:14'): [[4, 6790, 8030]],
    ('husary', '20:98'): [[5, 9870, 11110]], ('husary', '27:56'): [[12, 21350, 23030]], ('husary', '46:30'): [[2, 5230, 6550]],
    ('hudhaify', '3:103'): [[19, 34129, 35689]],
    ('hudhaify', '24:35'): [[13, 18769, 20369], [25, 39749, 40429]],
    ('hudhaify', '46:21'): [[19, 26529, 27769]],
    ('shuraim', '12:50'): [[0, 74, 634], [1, 634, 1234], [2, 1234, 1794], [3, 1914, 2234], [4, 2394, 3154], [5, 3354, 4434], [6, 4554, 5114], [7, 5194, 5594], [8, 5594, 5954], [9, 6034, 6354], [10, 6474, 7034], [11, 7074, 7714], [12, 7794, 7914], [13, 8074, 8514], [14, 8754, 9314], [15, 9474, 9914], [16, 10034, 10714], [17, 10714, 12114], [18, 12394, 12994], [19, 13034, 13434], [20, 13594, 14874], [21, 14914, 15834]],
    ('shuraim', '12:53'): [[3, 2114, 2754]],
    ('shuraim', '12:75'): [[0, 74, 474], [1, 634, 2234], [2, 2354, 2514], [3, 2834, 3314], [4, 3354, 3514], [5, 3634, 4194], [6, 4314, 4754], [7, 4794, 6834], [8, 7034, 7794], [9, 7794, 8274], [10, 8434, 9794]],
    ('shuraim', '12:76'): [[0, 474, 1034], [1, 1034, 2114], [2, 2194, 2634], [3, 2674, 4234], [4, 4274, 4874], [5, 4954, 5474], [6, 5474, 6354], [7, 6514, 6634], [8, 6914, 8034], [9, 8074, 8914], [10, 9114, 9794], [11, 9834, 10314], [12, 10474, 11394], [13, 11634, 11754], [14, 11954, 12314], [15, 12354, 13034], [16, 13074, 13634], [17, 13714, 13834], [18, 13994, 14394], [19, 14434, 14994], [20, 15074, 15474], [21, 15634, 15754], [22, 16074, 17394], [23, 17554, 18434], [24, 18714, 19234], [25, 19274, 20034], [26, 20354, 20514], [27, 21314, 22994], [28, 23234, 23994], [29, 24074, 24594], [30, 24714, 24874], [31, 25114, 25794], [32, 25874, 27714]],
    ('shuraim', '12:86'): [[6, 14694, 15374]],
    ('shuraim', '20:121'): [[9, 13754, 14194]],
    ('shuraim', '24:35'): [[1, 954, 1314]],
    ('shuraim', '24:45'): [[6, 7074, 7634]],
    ('shuraim', '40:64'): [[0, 194, 874], [1, 1034, 1354], [2, 1514, 1954], [3, 1954, 2394], [4, 2434, 2994], [5, 3034, 3594], [6, 3874, 5354], [7, 5394, 6554], [8, 6794, 7794], [9, 10994, 11714], [10, 11794, 12434], [11, 12514, 13394], [12, 13594, 13874], [13, 14034, 15314], [14, 15594, 16354], [15, 16514, 16954], [16, 16994, 17634], [17, 17714, 18714], [18, 18874, 19314], [19, 19354, 19754], [20, 19754, 21034]],
    ('shuraim', '70:31'): [[2, 1234, 2914]],
    ('shuraim', '78:40'): [[0, 114, 834], [1, 994, 2434], [2, 2514, 3514], [3, 3634, 4274], [4, 4834, 5274], [5, 5354, 6354], [6, 6354, 6954], [7, 7074, 7194], [8, 7394, 8154], [9, 8234, 8914], [10, 8954, 9794], [11, 9834, 10674], [12, 10754, 11794], [13, 11994, 12754], [14, 12874, 13674]],
    ('shuraim', '91:14'): [[0, 0, 914], [1, 954, 1914], [2, 2354, 3074], [3, 3114, 3754], [4, 3834, 4754], [5, 4834, 6074], [6, 6154, 7194]],
    ('shuraim', '91:15'): [[0, 34, 354], [1, 554, 1234], [2, 1314, 2434]],
}
# The dataset counts one word more here than is said as one on our pages: which of its words is the second part of the one before
SPLIT = {'2:181': 3, '8:6': 4, '13:37': 8, '37:130': 3, '12:1': 1, '15:1': 1}

def clean(k, n, segments, fix, earlier=0):
    """[begins, ends] of each of the n words, in ms, in order. earlier: what the played file is ahead of the one that was timed."""
    segments = [{**s, 'start_ms': max(0, s['start_ms'] - earlier), 'end_ms': max(0, s['end_ms'] - earlier)} for s in segments]
    over = max((s['word_end'] for s in segments), default=0) > n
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
        T = {k: [round(t/10) for x in clean(k, len(v[k]['w']), rows[k], FIX.get((name, k), []), 0 if k in SAME.get(name, ()) else EARLIER.get(name, 0)) for t in x] for k in v}
        json.dump(T, open(f'{DATA}/{name}/p{p}.json', 'w'), separators=(',', ':'))
    print(name, sum(os.path.getsize(f'{DATA}/{name}/p{p}.json') for p in range(1, 605))//1000, 'kB')
