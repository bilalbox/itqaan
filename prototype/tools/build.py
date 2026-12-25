# /// script
# dependencies = ["fonttools", "brotli"]
# ///
"""PROTOTYPE. Bundles juz 1 plus the pages its look-alikes sit on. Run: uv run build.py (after fetch_layout.py)."""
import json, os, re
from fontTools.ttLib import TTFont
from fetch_fonts import fetch
from analyse import load, words, bare, verse_points

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
UNITS = load('manifest.json')['units']
CORE = list(range(1, 23))

# ---- layout index
PAGES, WHERE, QPC = {}, {}, {}
for p in range(1, 605):
    d = json.load(open(f'{HERE}/cache/{p}.json')); PAGES[p] = d['verses']
    for v in d['verses']:
        k = tuple(map(int, v['verse_key'].split(':')))
        ws = [w for w in v['words'] if w['char_type_name'] == 'word']
        WHERE[k] = [w['page_number'] for w in ws]
        QPC[k] = [w['text_qpc_hafs'] for w in ws]

def merge(s, a, spots):
    """Per counterpart: join spots that are really one swapped phrase, drop spelling-only ones."""
    by = {}
    for (i, n), xs in spots.items():
        for x in xs: by.setdefault(x['ref'], []).append(dict(x, i=i, n=n))
    out = []
    for ref, ps in by.items():
        A, B = [bare(w) for w in words(s, a)], [bare(w) for w in words(*ref)]
        ps.sort(key=lambda x: x['i']); acc = []
        for x in ps:
            if acc:
                q = acc[-1]; gap = x['i']-(q['i']+q['n'])
                qa, xb = A[q['i']:q['i']+q['n']], B[x['j']:x['j']+x['m']]
                qb, xa = B[q['j']:q['j']+q['m']], A[x['i']:x['i']+x['n']]
                swap = gap <= 4 and ((qb and xa and set(xa) <= set(qb)) or (qa and xb and set(xb) <= set(qa)))
                if gap <= 1 or swap:
                    q['n'] = x['i']+x['n']-q['i']; q['m'] = x['j']+x['m']-q['j']
                    q['dabt'] = q['dabt'] or x['dabt']; q['tawjih'] = q['tawjih'] or x['tawjih']; continue
            acc.append(dict(x))
        for x in acc:
            mine, his = A[x['i']:x['i']+x['n']], B[x['j']:x['j']+x['m']]
            norm = lambda l: [re.sub('^ابرهم$|^ابرهيم$|^ابراهيم$', 'IBR', w) for w in l]
            if norm(mine) == norm(his) == ['IBR']: continue
            if x['score'] < .3 and not x['dabt'] and x['ctx'] < 5: continue
            if x['n'] > 7 or x['m'] > 7: continue
            x['mine'] = mine; x['his'] = his; out.append(x)
    return out

def row(k, at, n, other, pad=3):
    w = QPC[k]; b = [bare(x) for x in words(*k)]
    return dict(s=k[0], a=k[1], p=WHERE[k][min(at, len(w)-1)], at=at,
        pre=w[max(0, at-pad):at], mid=[[t, 0 if bb in other else 1] for t, bb in zip(w[at:at+n], b[at:at+n])],
        post=w[at+n:at+n+pad], lead=at > pad, tail=at+n+pad < len(w))

def look_alikes(k):
    groups = {}
    for x in merge(*k, verse_points(*k)): groups.setdefault((x['i'], x['n']), []).append(x)
    out = []
    for (i, n), xs in sorted(groups.items()):
        xs.sort(key=lambda x: -x['score'])
        his = {w for x in xs for w in x['his']}
        notes, seen = [], set()
        for x in xs:
            if x['dabt'] and x['dabt'] not in seen: seen.add(x['dabt']); notes.append([x['dabt'], x['tawjih']])
        out.append(dict(i=i, n=n, score=xs[0]['score'], here=row(k, i, n, his),
            there=[row(x['ref'], x['j'], x['m'], set(xs[0]['mine'])) for x in xs[:4]], notes=notes[:2]))
    return out

def irab(k, raw):
    rows, at, ws = [], 0, [bare(w) for w in words(*k)]
    for line in raw.split('\n'):
        if not line.strip() or line.lstrip().startswith('{'): continue
        m = re.match(r'^([^:]{1,60}):\s*(.+)$', line.strip())
        if not m:
            if rows: rows[-1][1] += ' ' + line.strip()
            continue
        first = bare(m[1].split()[0].strip('"«»')); hit = -1
        for j in range(at, min(at+16, len(ws))):
            if ws[j].replace('ا', '') == first.replace('ا', ''): hit = j; at = j+1; break
        rows.append([m[1].strip(), m[2].strip(), hit])
    return rows

SYM = {'$': 'c', '*': 'o'}
slug = lambda r: ''.join(SYM.get(c) or (c.lower()+'2' if c != c.lower() else c) for c in r)
def raghib(root):
    try: ps = load(f'lexicon/{slug(root)}.json').get('mufradat') or []
    except FileNotFoundError: return None
    return ps[:2]

LA = {}
def la(k):
    if k not in LA: LA[k] = look_alikes(k)
    return LA[k]
want = set(CORE)
for p in CORE:
    for v in PAGES[p]:
        for sp in la(tuple(map(int, v['verse_key'].split(':')))):
            for t in sp['there']:
                if sp['score'] >= .35 or sp['notes']: want.add(t['p'])
want = sorted(want); print(len(want), 'pages', want)

fetch(want)

index = dict(surahs=[[u['name'], u['phonetic']] for u in UNITS], pages=[])
for p in want:
    f = TTFont(f'{ROOT}/fonts/p{p}.woff2'); cmap, hmtx, em = f.getBestCmap(), f['hmtx'], f['head'].unitsPerEm
    lines, V, R = {}, {}, {}
    for v in PAGES[p]:
        k = tuple(map(int, v['verse_key'].split(':')))
        wi = 0
        for w in v['words']:
            end = w['char_type_name'] != 'word'
            if w['page_number'] == p:
                lines.setdefault(w['line_number'], []).append([w['code_v2'], v['verse_key'], -1 if end else wi])
            if not end: wi += 1
        sv = load(f'surah/{k[0]:03d}.json')['verses'][k[1]-1]
        W = []
        for w in sv['w']:
            stem = next((s for s in w['s'] if s['k'] == 'm'), {})
            r = stem.get('r')
            if r and r not in R:
                q = raghib(r)
                if q: R[r] = q
            W.append(dict(t=QPC[k][w['n']-1], m=w.get('m'), e=w.get('e'), i=w.get('i'), l=stem.get('la'), r=r, ra=stem.get('ra')))
        V[v['verse_key']] = dict(ma=sv.get('ma'), en=re.sub(r'^\d+\.\s*', '', sv.get('en') or ''), ir=irab(k, sv.get('ir') or ''), w=W, mt=la(k))
    width = lambda l: sum(hmtx[cmap[ord(c)]][0] for g in l for c in g[0] if ord(c) in cmap)/em
    ws = {n: round(width(l), 3) for n, l in lines.items()}
    f = TTFont(f'{ROOT}/fonts/t{p}.woff2'); cmap, hmtx, em = f.getBestCmap(), f['hmtx'], f['head'].unitsPerEm
    assert all(ord(c) in cmap for l in lines.values() for g in l for c in g[0]), p
    tw = {n: round(width(l), 3) for n, l in lines.items()}
    first = PAGES[p][0]
    json.dump(dict(p=p, lines={n: lines[n] for n in sorted(lines)}, lw=ws, tw=tw, v=V, raghib=R), open(f'{ROOT}/data/p{p}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    index['pages'].append(dict(p=p, juz=first['juz_number'], s=int(first['verse_key'].split(':')[0]), w=max(ws.values())))
json.dump(index, open(f'{ROOT}/data/index.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('spots in core', sum(len(la(tuple(map(int, v['verse_key'].split(':'))))) for p in CORE for v in PAGES[p]))
print('em widths', sorted({round(x['w'], 1) for x in index['pages']}))
