"""Fetches the mushaf fonts of all 604 pages, exactly as Quran.com serves them. Never change these files: see public/fonts/NOTICES.txt. Run: python3 tools/fetch_fonts.py"""
import os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

FONTS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'fonts')
BASE = 'https://verses.quran.foundation/fonts/quran/hafs/'


def save(name, path):
    f = f'{FONTS}/{name}.woff2'
    if os.path.exists(f):
        return
    for again in (True, True, False):
        try:
            b = urllib.request.urlopen(urllib.request.Request(BASE + path + '.woff2', headers={'User-Agent': 'curl/8'}), timeout=60).read()
            break
        except OSError:
            if not again:
                raise
    if b[:4] != b'wOF2':
        sys.exit(f'{path} is not a font')
    with open(f + '.part', 'wb') as o:
        o.write(b)
    os.replace(f + '.part', f)


def fetch(pages=range(1, 605)):  # p: the plain page (V2). t: the same glyph codes with tajwid colours (V4), with widths of its own
    jobs = [('hafs', 'uthmanic_hafs/UthmanicHafs1Ver18')]
    jobs += [j for p in pages for j in ((f'p{p}', f'v2/woff2/p{p}'), (f't{p}', f'v4/colrv1/woff2/p{p}'))]
    with ThreadPoolExecutor(6) as x:
        list(x.map(lambda j: save(*j), jobs))


if __name__ == '__main__':
    fetch()
    print('fonts ready')
