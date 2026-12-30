# Clips of ordinary readers labelled correct (RetaSy, CC BY 4.0), each with its ayah. python3 clips.py out-folder
import concurrent.futures as cf, glob, json, os, re, sys, urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../..')
OUT = sys.argv[1]
URL = 'https://datasets-server.huggingface.co/rows?dataset=RetaSy%2Fquranic_audio_dataset&config=default&split=train&offset={}&length=100'
def letters(s):
    s = re.sub(r'[ٱأإآاىٰـ\u0670]', '', s).replace('ی', 'ي').replace('ک', 'ك')
    s = re.sub(r'[ئؤء]', '', s)
    return re.sub(r'[^\u0621-\u064a]', '', re.sub(r'[ًٌٍَُِّْ]', '', s))
ayat = {}
for f in glob.glob(f'{ROOT}/public/data/p*.json'):
    for k, v in json.load(open(f))['v'].items():
        ayat.setdefault(letters(' '.join(w['t'] for w in v['w'])), []).append(k)
def rows(o):
    for _ in range(4):
        try: return json.load(urllib.request.urlopen(URL.format(o), timeout=25))['rows']
        except Exception: pass
    return []
def get(x):
    r = x['row']
    if r['final_label'] != 'correct': return None
    ks = ayat.get(letters(r['Aya']))
    if not ks: return None
    try: open(f"{OUT}/{x['row_idx']}.wav", 'wb').write(urllib.request.urlopen(r['audio'][0]['src'], timeout=30).read())
    except Exception: return None
    return {'id': x['row_idx'], 'k': ks[0], 'who': r['reciter_id']}
def page(o): return rows(o)
with cf.ThreadPoolExecutor(8) as ex:
    all_ = [x for r in ex.map(page, range(0, 6900, 100)) for x in r]
    got = [x for x in ex.map(get, all_) if x]
json.dump(got, open(f'{OUT}/clips.json', 'w'))
print(len(all_), 'rows', sum(x['row']['final_label'] == 'correct' for x in all_), 'correct', len(got), 'clips', len({x['who'] for x in got}), 'readers', len({x['k'] for x in got}), 'ayat')
