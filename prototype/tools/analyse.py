"""PROTOTYPE. Finds where similar ayat part, word by word, from lenses' pair list."""
import json, os, re, difflib, functools, collections
LENSES = os.path.expanduser('~/mycode/lenses/public/data/quran/')

@functools.cache
def load(path): return json.load(open(LENSES + path))
def words(s, a): return [w['a'] for w in load(f'surah/{s:03d}.json')['verses'][a-1]['w']]

MARKS = re.compile('[\u06d6-\u06dc\u06de-\u06e4\u06e7-\u06ed\u0640]')
DIAC = re.compile('[\u064b-\u065f\u0670\u06d6-\u06ed\u0640]')
def voc(w):  # vocalised, minus waqf signs and the assimilation shadda / tanwin shapes that only tajwid changes
    w = MARKS.sub('', w)
    w = re.sub('^([^\u064b-\u0652])\u0651', r'\1', w)
    return w
def bare(w):
    w = DIAC.sub('', w.replace('\u0670', 'ا'))
    return re.sub('[أإآٱ]', 'ا', w).replace('ى', 'ي').replace('ؤ', 'و').replace('ئ', 'ي').replace('ة', 'ه')

def points(src, tgt):
    """Places where src and tgt part, each held by shared wording next to it."""
    A, B = [voc(w) for w in words(*src)], [voc(w) for w in words(*tgt)]
    ops = difflib.SequenceMatcher(None, A, B, autojunk=False).get_opcodes()
    out = []
    for k, (t, i1, i2, j1, j2) in enumerate(ops):
        if t == 'equal': continue
        before = ops[k-1][2]-ops[k-1][1] if k else 0
        after = ops[k+1][2]-ops[k+1][1] if k+1 < len(ops) else 0
        if max(before, after) < 2 or before+after < 3: continue
        # an open end is just "the ayah goes on differently"
        if (not after or not before) and max(i2-i1, j2-j1) > 3: continue
        if max(i2-i1, j2-j1) > 4: continue
        out.append(dict(i=i1, n=i2-i1, j=j1, m=j2-j1, before=before, after=after))
    return out

HEADING = re.compile(r'^\s*(ضبط|تشابه|الضوابط في|مواضع)[^:\n]{0,40}[(﴿"«{][^)﴾"»}]*[)﴾"»}]?\s*$')
def note(m):
    d, t = (m.get('dabt') or '').strip(), (m.get('tawjih') or '').strip()
    if t: return d, t
    if not d or HEADING.match(d) or len(bare(d).split()) < 6: return '', ''
    return d, ''

def verse_points(s, a):
    ms = {v['v']: v['matches'] for v in load(f'mutashabih/{s:03d}.json')['verses']}.get(a, [])
    spots = collections.OrderedDict()
    for m in ms:
        t = (m['sura'], m['ayah'])
        for p in points((s, a), t):
            tw, sw = words(*t), words(s, a)
            text = ' '.join(tw[p['j']:p['j']+p['m']])
            mine = ' '.join(sw[p['i']:p['i']+p['n']])
            d, tj = note(m)
            nb = ' '+bare(d+' '+tj)+' '
            cue = [bare(w) for w in (mine+' '+text).split() if len(bare(w)) > 2]
            ok = bool(d) and (m['score'] >= .55 or any(c in nb for c in cue))
            spots.setdefault((p['i'], p['n']), []).append(dict(ref=t, j=p['j'], m=p['m'], text=text, mine=mine,
                ctx=p['before']+p['after'], score=m['score'], dabt=d if ok else '', tawjih=tj if ok else ''))
    return spots
