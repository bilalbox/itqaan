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

ATTACHMENT_RE = re.compile(
    r'(حسب المرفق|كما في المرفق|انظر المرفق|في المرفق|في الصورة|بالصورة|انظر الصورة)'
)
HEADING = re.compile(
    r'^\s*(ضبط|(?:ال)?تشابه|الضوابط ف[يى]|مواضع)[^:\n]{0,55}:?'
    r'(?:'
    r'(?:[\s\n]*[(﴿"«{][^)﴾"»}]*[)﴾"»}]?)+(?:\s*سورة\s+\S+)?'
    r'|[\s\n]+[^\n(﴿"«{}]*﴾'
    r')\s*$'
)
def clean_note(s):
    s = re.sub(r'\r\n?', '\n', s or '')
    return '\n'.join(re.sub(r'[ \t]+', ' ', ln).strip() for ln in s.split('\n')).strip()
def note_key(s):
    return ' '.join((s or '').split())
def note(m):
    d, t = clean_note(m.get('dabt')), clean_note(m.get('tawjih'))
    if t: return d, t
    if not d or HEADING.match(d) or ATTACHMENT_RE.search(d) or len(bare(d).split()) < 6: return '', ''
    return d, ''
_MAQTU_MAWSUL = (
    ('انلا', 'الا'),
    ('منما', 'مما'),
    ('عنما', 'عما'),
    ('انما', 'اما'),
    ('عنمن', 'عمن'),
    ('منمن', 'ممن'),
    ('فانلم', 'فالم'),
)
def sound_fold(bare_words):
    s = ''.join(bare_words)
    for src, dst in _MAQTU_MAWSUL:
        s = s.replace(src, dst)
    return s
def merge_spots(s, a, spots, min_score=0.3, min_ctx=5):
    """Per counterpart: join spots that are really one swapped phrase, drop spelling-only ones."""
    by = {}
    for (i, n), xs in spots.items():
        for x in xs: by.setdefault(x['ref'], []).append(dict(x, i=i, n=n))
    out = []
    A = [bare(w) for w in words(s, a)]
    for ref, ps in by.items():
        B = [bare(w) for w in words(*ref)]
        ps.sort(key=lambda x: x['i']); acc = []
        for x in ps:
            if acc:
                q = acc[-1]; gap = x['i']-(q['i']+q['n'])
                qa, xb = A[q['i']:q['i']+q['n']], B[x['j']:x['j']+x['m']]
                qb, xa = B[q['j']:q['j']+q['m']], A[x['i']:x['i']+x['n']]
                swap = gap <= 4 and ((qb and xa and set(xa) <= set(qb)) or (qa and xb and set(xb) <= set(qa)))
                if gap <= 1 or swap:
                    q['n'] = x['i']+x['n']-q['i']; q['m'] = x['j']+x['m']-q['j']
                    q['dabt'] = q.get('dabt') or x.get('dabt', '')
                    q['tawjih'] = q.get('tawjih') or x.get('tawjih', '')
                    q['has_dabt'] = q.get('has_dabt') or x.get('has_dabt', False)
                    q['score'] = max(q['score'], x['score'])
                    continue
            acc.append(dict(x))
        for x in acc:
            mine, his = A[x['i']:x['i']+x['n']], B[x['j']:x['j']+x['m']]
            norm = lambda l: [re.sub('^ابرهم$|^ابرهيم$|^ابراهيم$', 'IBR', w) for w in l]
            if norm(mine) == norm(his) == ['IBR']: continue
            if len(mine) != len(his) and sound_fold(mine) == sound_fold(his): continue
            if min_score > 0 and x['score'] < min_score and not x.get('has_dabt') and not x.get('dabt') and x['ctx'] < min_ctx: continue
            if x['n'] > 7 or x['m'] > 7: continue
            x['mine'] = mine; x['his'] = his; out.append(x)
    return out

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
            raw_d = clean_note(m.get('dabt'))
            raw_t = clean_note(m.get('tawjih'))
            nb = ' '+bare(d+' '+tj)+' '
            raw_nb = ' '+bare(raw_d+' '+raw_t)+' '
            cue = [bare(w) for w in (mine+' '+text).split() if len(bare(w)) > 2]
            ok = bool(d) and (m['score'] >= .55 or any(c in nb for c in cue))
            # Preserve existing lenses pairs whose dabt was only stripped as a bare heading or attachment note
            has_d = bool(raw_d) and (bool(HEADING.match(raw_d)) or bool(ATTACHMENT_RE.search(raw_d))) and len(bare(raw_d).split()) >= 6 and (m['score'] >= .55 or any(c in raw_nb for c in cue))
            spots.setdefault((p['i'], p['n']), []).append(dict(ref=t, j=p['j'], m=p['m'], text=text, mine=mine,
                ctx=p['before']+p['after'], score=m['score'], dabt=d if ok else '', tawjih=tj if ok else '', has_dabt=has_d))
    return spots
