"""PROTOTYPE. Caches the 1421H Madani page layout (604 pages) from api.quran.com."""
import json, os, urllib.request
from concurrent.futures import ThreadPoolExecutor
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cache')
os.makedirs(OUT, exist_ok=True)
def get(p):
    f = f'{OUT}/{p}.json'
    if os.path.exists(f): return
    u = f'https://api.quran.com/api/v4/verses/by_page/{p}?words=true&word_fields=line_number,code_v2,text_qpc_hafs&per_page=50'
    for t in range(4):
        try:
            b = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'curl/8'}), timeout=30).read()
            json.loads(b); open(f, 'wb').write(b); return
        except Exception as e: err = e
    print('failed', p, err)
with ThreadPoolExecutor(4) as x: list(x.map(get, range(1, 605)))
print(len(os.listdir(OUT)), 'pages cached')
