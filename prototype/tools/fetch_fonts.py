# /// script
# dependencies = ["fonttools", "brotli"]
# ///
"""Fetches the King Fahd Complex's mushaf fonts, which are not ours to publish in this repository. Run: uv run prototype/tools/fetch_fonts.py"""
import io, json, os, urllib.request
from concurrent.futures import ThreadPoolExecutor
from fontTools.ttLib import TTFont, sfnt
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); BASE = 'https://verses.quran.foundation/fonts/quran/hafs/'
def get(path): return urllib.request.urlopen(urllib.request.Request(BASE + path, headers={'User-Agent': 'curl/8'}), timeout=60).read()
def save(name, data):
    with open(f'{ROOT}/fonts/{name}.part', 'wb') as f: f.write(data)
    os.replace(f'{ROOT}/fonts/{name}.part', f'{ROOT}/fonts/{name}')
def missing(name): return not os.path.exists(f'{ROOT}/fonts/{name}')

# Tajwid edition (KFGQPC V4, COLR v0): same codes as V2, its own widths. Saved as WOFF 1 with the colour table left raw,
# so app.js can write its own light / night colours into the bytes instead of relying on font-palette.
_encode = sfnt.WOFFDirectoryEntry.encodeData
def _raw_cpal(self, data):
    if str(self.tag) == 'CPAL': self.uncompressed = True
    return _encode(self, data)
sfnt.WOFFDirectoryEntry.encodeData = _raw_cpal

def page(p):
    if missing(f'p{p}.woff2'): save(f'p{p}.woff2', get(f'v2/woff2/p{p}.woff2'))
    if missing(f't{p}.woff'):
        t = TTFont(io.BytesIO(get(f'v4/colrv1/woff2/p{p}.woff2')), recalcTimestamp=False); assert t['COLR'].version == 0 and len(t['CPAL'].palettes[0]) == 16
        t['CPAL'].palettes = t['CPAL'].palettes[:1]; t.flavor = 'woff'; out = io.BytesIO(); t.save(out); save(f't{p}.woff', out.getvalue())
def fetch(pages):
    if missing('hafs.woff2'): save('hafs.woff2', get('uthmanic_hafs/UthmanicHafs1Ver18.woff2'))
    with ThreadPoolExecutor(6) as x: list(x.map(page, pages))
if __name__ == '__main__':
    pages = [x['p'] for x in json.load(open(f'{ROOT}/data/index.json'))['pages']]; fetch(pages); print(f'fonts ready for {len(pages)} pages')
