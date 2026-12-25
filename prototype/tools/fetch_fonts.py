"""Fetches the mushaf fonts of the pages in data/index.json, exactly as Quran.com serves them. Never change these files: see fonts/NOTICES.txt. Run: python3 prototype/tools/fetch_fonts.py"""
import json, os, urllib.request
from concurrent.futures import ThreadPoolExecutor
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); BASE = 'https://verses.quran.foundation/fonts/quran/hafs/'
def save(name, path):
    f = f'{ROOT}/fonts/{name}.woff2'
    if os.path.exists(f): return
    b = urllib.request.urlopen(urllib.request.Request(BASE + path + '.woff2', headers={'User-Agent': 'curl/8'}), timeout=60).read()
    with open(f + '.part', 'wb') as o: o.write(b)
    os.replace(f + '.part', f)
def fetch(pages): # p: the plain page (V2). t: the same glyph codes with tajwid colours (V4), with widths of its own
    jobs = [('hafs', 'uthmanic_hafs/UthmanicHafs1Ver18')] + [j for p in pages for j in ((f'p{p}', f'v2/woff2/p{p}'), (f't{p}', f'v4/colrv1/woff2/p{p}'))]
    with ThreadPoolExecutor(6) as x: list(x.map(lambda j: save(*j), jobs))
if __name__ == '__main__':
    pages = [x['p'] for x in json.load(open(f'{ROOT}/data/index.json'))['pages']]; fetch(pages); print(f'fonts ready for {len(pages)} pages')
