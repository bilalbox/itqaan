# /// script
# dependencies = ["fonttools", "brotli"]
# ///
"""Builds public/data: one file for each of the 604 pages, and index.json. Reads the Lenses project beside this one,
plus cached Quranpedia v2 files in tools/cache/qp_v2/ ({s:03d}.json).
Run: python3 tools/fetch_layout.py, python3 tools/fetch_fonts.py, python3 tools/fetch_qp_v2.py, then uv run tools/build_data.py"""
import json, os, re
from fontTools.ttLib import TTFont
from analyse import load, words, bare, note, note_key, merge_spots, verse_points
from openings import opening_groups
from qp_v2 import assert_qp_v2_ready, merge_qp_v2

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(os.path.dirname(HERE), 'public')
UNITS = load('manifest.json')['units']

# ---- layout index
PAGES, WHERE, QPC = {}, {}, {}
for p in range(1, 605):
    d = json.load(open(f'{HERE}/cache/{p}.json')); PAGES[p] = d['verses']
    for v in d['verses']:
        k = tuple(map(int, v['verse_key'].split(':')))
        ws = [w for w in v['words'] if w['char_type_name'] == 'word']
        WHERE[k] = [w['page_number'] for w in ws]
        QPC[k] = [w['text_qpc_hafs'] for w in ws]

def row(k, at, n, other, pad=3):
    w = QPC[k]; b = [bare(x) for x in words(*k)]
    return dict(s=k[0], a=k[1], p=WHERE[k][min(at, len(w)-1)], at=at,
        pre=w[max(0, at-pad):at], mid=[[t, 0 if bb in other else 1] for t, bb in zip(w[at:at+n], b[at:at+n])],
        post=w[at+n:at+n+pad], lead=at > pad, tail=at+n+pad < len(w))

def look_alikes(k):
    groups = {}
    for x in merge_spots(*k, verse_points(*k)): groups.setdefault((x['i'], x['n']), []).append(x)
    out = []
    for (i, n), xs in sorted(groups.items()):
        xs.sort(key=lambda x: -x['score'])
        his = {w for x in xs for w in x['his']}
        notes, seen = [], set()
        for x in xs:
            nk = note_key(x['dabt'])
            if x['dabt'] and nk not in seen: seen.add(nk); notes.append([x['dabt'], x['tawjih']])
        out.append(dict(i=i, n=n, score=xs[0]['score'], here=row(k, i, n, his),
            there=[row(x['ref'], x['j'], x['m'], set(xs[0]['mine'])) for x in xs[:4]], notes=notes[:2]))
    ogs = OPENINGS.get(k)
    if ogs:
        raw_notes = {}
        for m in {v['v']: v['matches'] for v in load(f'mutashabih/{k[0]:03d}.json')['verses']}.get(k[1], []):
            d, tj = note(m)
            if d:
                raw_notes[(m['sura'], m['ayah'])] = [d, tj]
        by_span = {(x['i'], x['n']): x for x in out}
        for og in ogs:
            key = (og['i'], og['n'])
            item = dict(og)
            is_ident_open = all(own == 0 for _, own in item['here']['mid'])
            if key in by_span:
                cur = by_span[key]
                if is_ident_open and any(not r['mid'] for r in cur['there']):
                    notes, seen_n = [], set()
                    for r in item['there']:
                        rn = raw_notes.get((r['s'], r['a']))
                        if rn and note_key(rn[0]) not in seen_n:
                            seen_n.add(note_key(rn[0]))
                            notes.append(rn)
                    item['notes'] = notes[:2]
                    out[out.index(cur)] = item
                    by_span[key] = item
                else:
                    seen = {(r['s'], r['a'], r['at']) for r in cur['there']}
                    for r in item['there']:
                        rk = (r['s'], r['a'], r['at'])
                        if rk not in seen and len(cur['there']) < 6:
                            seen.add(rk)
                            cur['there'].append(r)
                    cur['score'] = max(cur['score'], item['score'])
            else:
                notes, seen_n = [], set()
                for r in item['there']:
                    rn = raw_notes.get((r['s'], r['a']))
                    if rn and note_key(rn[0]) not in seen_n:
                        seen_n.add(note_key(rn[0]))
                        notes.append(rn)
                item['notes'] = notes[:2]
                out.append(item)
                by_span[key] = item
    return merge_qp_v2(k, out, QPC, WHERE, row)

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
# The source files each ayah under its page in an older edition. Its words carry the page they are on in this one, which is what counts.
by_page = {p: [] for p in PAGES}
for vs in PAGES.values():
    for v in vs:
        on = {w['page_number'] for w in v['words']}
        assert len(on) == 1, v['verse_key'] # no ayah runs over onto the next page
        by_page[on.pop()].append(v)
PAGES = {p: sorted(vs, key=lambda v: tuple(map(int, v['verse_key'].split(':')))) for p, vs in by_page.items()}
assert sum(map(len, PAGES.values())) == 6236

assert_qp_v2_ready()
OPENINGS = opening_groups(QPC, WHERE, bare)

# ---- the lines left empty for a sura's title and its basmala (al-Fatiha's is its first ayah, al-Tawba has none). 18 titles stand at the foot of the page before.
HEADS, OPENS = {}, {}
for p, vs in PAGES.items():
    for v in vs:
        k = tuple(map(int, v['verse_key'].split(':')))
        for w in v['words']:
            if k[1] == 1: OPENS.setdefault(k[0], (w['page_number'], w['line_number']))
used = {(w['page_number'], w['line_number']) for vs in PAGES.values() for v in vs for w in v['words']}
free = [(p, n) for p in range(3, 605) for n in range(1, 16) if (p, n) not in used]
for s, at in sorted(OPENS.items(), key=lambda x: x[1]):
    mine = [g for g in free if g < at]; free = [g for g in free if g > at]
    if s < 3: continue # the first two pages are laid out by themselves
    assert len(mine) == (1 if s == 9 else 2), (s, mine)
    for (p, n), what in zip(mine, ('sura', 'basmala')): HEADS.setdefault(p, {})[n] = [what, s]
assert not free, free
HEADS[1] = {1: ['sura', 1]}; HEADS[2] = {1: ['sura', 2], 2: ['basmala', 2]}
want = range(1, 605)
os.makedirs(f'{ROOT}/data/id', exist_ok=True) # the Indonesian Mukhtasar by itself, for those who read it

SPELL = {'ابراهيم': 'إبراهيم', 'الانسان': 'الإنسان', 'الإنفطار': 'الانفطار', 'الإنشقاق': 'الانشقاق', # slips in the source's sura names
    "Āl ʿim'rān": "Āl ʿImrān", "Al-Nisāa": "Al-Nisāʾ", "Al-Māidah": "Al-Māʾidah", "Ib'rāhīm": "Ibrāhīm", "Al-Ḥij'r": "Al-Ḥijr", "Al-Isrā": "Al-Isrāʾ",
    "Ṭā hā": "Ṭā Hā", "Al-Anbiyāa": "Al-Anbiyāʾ", "Al-Ḥaj": "Al-Ḥajj", "Al-Mu'minūn": "Al-Muʾminūn", "Al-Fur'qān": "Al-Furqān", "Al-Shuʿarā": "Al-Shuʿarāʾ",
    "Al-ʿankabūt": "Al-ʿAnkabūt", "Luq'mān": "Luqmān", "Saba": "Sabaʾ", "Yā sīn": "Yā Sīn", "Al-Ṣāfāt": "Al-Ṣāffāt", "Al-Zukh'ruf": "Al-Zukhruf",
    "Al-Mum'taḥanah": "Al-Mumtaḥanah", "Al-Ṣaf": "Al-Ṣaff", "Al-Ḥāqah": "Al-Ḥāqqah", "Al-Jin": "Al-Jinn", "Al-Muzamil": "Al-Muzzammil", "Al-Mudathir": "Al-Muddaththir",
    "Al-Mur'salāt": "Al-Mursalāt", "Al-Naba": "Al-Nabaʾ", "ʿabasa": "ʿAbasa", "Al-Muṭafifīn": "Al-Muṭaffifīn", "Al-ʿalaq": "Al-ʿAlaq", "Al-Bayinah": "Al-Bayyinah",
    "Al-ʿādiyāt": "Al-ʿĀdiyāt", "Al-ʿaṣr": "Al-ʿAṣr",}
index = dict(surahs=[[SPELL.get(u['name'], u['name']), SPELL.get(u['phonetic'], u['phonetic']), u['verses']] for u in UNITS], pages=[], juz=[])
for p in want:
    f = TTFont(f'{ROOT}/fonts/p{p}.woff2'); cmap, hmtx, em = f.getBestCmap(), f['hmtx'], f['head'].unitsPerEm
    lines, V, R, ID = {}, {}, {}, {}
    for v in PAGES[p]:
        k = tuple(map(int, v['verse_key'].split(':')))
        wi = 0
        for w in v['words']:
            end = w['char_type_name'] != 'word'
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
        ID[v['verse_key']] = sv['mk']
        V[v['verse_key']] = dict(ma=sv.get('ma'), en=re.sub(r'^\d+\.\s*', '', sv.get('en') or ''), ir=irab(k, sv.get('ir') or ''), w=W, mt=la(k))
    width = lambda l: sum(hmtx[cmap[ord(c)]][0] for g in l for c in g[0] if ord(c) in cmap)/em
    ws = {n: round(width(l), 3) for n, l in lines.items()}
    f = TTFont(f'{ROOT}/fonts/t{p}.woff2'); cmap, hmtx, em = f.getBestCmap(), f['hmtx'], f['head'].unitsPerEm
    assert all(ord(c) in cmap for l in lines.values() for g in l for c in g[0]), p
    tw = {n: round(width(l), 3) for n, l in lines.items()}
    first = PAGES[p][0]
    json.dump(dict(p=p, heads=HEADS.get(p, {}), lines={n: lines[n] for n in sorted(lines)}, lw=ws, tw=tw, v=V, raghib=R), open(f'{ROOT}/data/p{p}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    json.dump(ID, open(f'{ROOT}/data/id/p{p}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    index['pages'].append(dict(p=p, juz=first['juz_number'], s=int(first['verse_key'].split(':')[0]), a=int(first['verse_key'].split(':')[1]), w=max(ws.values())))
    for v in PAGES[p]:
        if v['juz_number'] > len(index['juz']): index['juz'].append(list(map(int, v['verse_key'].split(':'))))
# the text by itself, to search in: a list for each sura, the words of an ayah parted by spaces (some words have a sign after a space of their own)
TEXT = [[' '.join(w.replace(' ', '\u00a0') for w in QPC[k]) for k in sorted(QPC) if k[0] == s] for s in range(1, 115)]
json.dump(TEXT, open(f'{ROOT}/data/text.json', 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(index, open(f'{ROOT}/data/index.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('em widths', sorted({round(x['w'], 1) for x in index['pages']}))
