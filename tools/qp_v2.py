"""Integrates cached Quranpedia v2 /mutashabihat additions (only what is new vs #1/existing).

Reads tools/cache/qp_v2/{s:03d}.json (114 per-surah files mapping str(a) -> data dict).
Drops author_ar, attachments, bare headings, and notes referencing unviewable attachments.
"""
import collections
import functools
import json
import os
import re

from analyse import ATTACHMENT_RE, HEADING, bare, clean_note, merge_spots, note_key, points, words

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE_DIR = os.path.join(HERE, 'cache', 'qp_v2')


def assert_qp_v2_ready():
    missing = [s for s in range(1, 115) if not os.path.exists(os.path.join(CACHE_DIR, f'{s:03d}.json'))]
    if missing:
        raise FileNotFoundError(
            f'Missing {len(missing)} Quranpedia v2 cache file(s) in {CACHE_DIR} '
            f'(first: {missing[:5]}). Run: python3 tools/fetch_qp_v2.py'
        )


@functools.cache
def _load_surah(s):
    path = os.path.join(CACHE_DIR, f'{s:03d}.json')
    if not os.path.exists(path):
        return {}
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    return data if isinstance(data, dict) else {}


def _parse_key(val):
    if not isinstance(val, str) or ':' not in val:
        return None
    try:
        s, a = map(int, val.split(':', 1))
        return (s, a)
    except ValueError:
        return None

QUOTE_RE = re.compile(r'\{[^}]*\}|﴿[^﴾]*﴾|\([^)]*\)')


def _parse_refs(ayahs_str):
    out = []
    for part in (ayahs_str or '').split(','):
        part = part.strip()
        if ':' not in part:
            continue
        try:
            s, a = map(int, part.split(':', 1))
            out.append((s, a))
        except ValueError:
            continue
    return out


def _is_bare_quote(txt):
    """True if removing quoted verses leaves fewer than 4 explanatory Arabic words."""
    rest = QUOTE_RE.sub(' ', txt)
    return len([w for w in bare(rest).split() if len(w) > 1]) < 4


def _clean_notes(qp_data):
    """Return list of (refs_set, text) for clean, standalone Quranpedia v2 notes."""
    out = []
    seen = set()
    for n in qp_data.get('notes') or []:
        if not isinstance(n, dict):
            continue
        txt = clean_note(n.get('text'))
        if not txt:
            continue
        nk = note_key(txt)
        if nk in seen:
            continue
        if HEADING.match(txt) or len(bare(txt).split()) < 6:
            continue
        if ATTACHMENT_RE.search(txt):
            continue
        seen.add(nk)
        out.append((set(_parse_refs(n.get('ayahs'))), txt))
    return out


def _build_spots(s, a, cands, QPC):
    """Convert novel (ts, ta) -> (score, kind) into merged LookAlike-ready spot dicts."""
    spots = collections.OrderedDict()
    for (ts, ta), (sc, kind) in sorted(cands.items(), key=lambda x: (-x[1][0], x[0][0], x[0][1])):
        if (ts, ta) not in QPC or kind == 'identical':
            continue
        for p in points((s, a), (ts, ta)):
            # Require stronger anchoring on both sides for n=0 gaps from phrase/note candidates
            if p['n'] == 0 and kind in ('phrase', 'note') and (p['before'] < 2 or p['after'] < 2):
                continue
            spots.setdefault((p['i'], p['n']), []).append(
                dict(
                    ref=(ts, ta),
                    j=p['j'],
                    m=p['m'],
                    ctx=p['before'] + p['after'],
                    score=sc,
                    dabt='',
                    tawjih='',
                    kind=kind,
                )
            )
    return merge_spots(s, a, spots, min_score=0)


def _make_identical_place(k, QPC, WHERE):
    s, a = k
    ws = QPC[k]
    post = QPC.get((s, a + 1), [])[:4]
    return dict(
        s=s,
        a=a,
        p=WHERE[k][0],
        at=0,
        pre=[],
        mid=[[t, 0] for t in ws],
        post=post,
        lead=False,
        tail=len(QPC.get((s, a + 1), [])) > 4,
    )


def _cue_words(m):
    ws = [w for w, _ in m['here']['mid']]
    for r in m['there']:
        ws.extend(w for w, _ in r['mid'])
    return ws


def merge_qp_v2(k, existing_mt, QPC, WHERE, row_fn):
    """Merge novel Quranpedia v2 pairs and clean notes into existing_mt in-place."""
    s, a = k
    qp = _load_surah(s).get(str(a))
    if not isinstance(qp, dict):
        return existing_mt
    existing_refs = {(r['s'], r['a']) for m in existing_mt for r in m['there']}
    clean_notes = _clean_notes(qp)

    # 1. Collect novel candidate pairs not already covered by #1 / existing_mt
    cands = {}
    ident_refs = []
    for x in qp.get('identical') or []:
        if not isinstance(x, dict):
            continue
        ref = _parse_key(x.get('key'))
        if ref and ref != k and ref in QPC and ref not in existing_refs:
            ident_refs.append(ref)
            cands[ref] = (1.0, 'identical')

    for x in qp.get('similar') or []:
        if not isinstance(x, dict):
            continue
        ref = _parse_key(x.get('key'))
        if ref and ref != k and ref in QPC and ref not in existing_refs:
            sc = (x.get('score') or 0) / 100.0
            if ref not in cands:
                cands[ref] = (sc, 'similar')

    for x in qp.get('shared_phrases') or []:
        ays = [ref for ref in _parse_refs(x.get('ayahs')) if ref != k and ref in QPC]
        if 1 <= len(ays) <= 7:  # 2..8 total including self
            for ref in ays:
                if ref not in existing_refs and ref not in cands:
                    cands[ref] = (0.6, 'phrase')

    for n in qp.get('notes') or []:
        if not isinstance(n, dict):
            continue
        ays = [ref for ref in _parse_refs(n.get('ayahs')) if ref != k and ref in QPC]
        if 1 <= len(ays) <= 5:  # 2..6 total including self
            for ref in ays:
                if ref not in existing_refs and ref not in cands:
                    cands[ref] = (0.7, 'note')

    def matching_notes_for(refs_set, cue_list, existing_notes):
        seen = {note_key(n[0]) for n in existing_notes}
        cue = [bare(w) for w in cue_list if len(bare(w)) > 2]
        out = []
        for n_refs, txt in clean_notes:
            nk = note_key(txt)
            if nk in seen or not (n_refs & refs_set):
                continue
            nb = ' ' + bare(txt) + ' '
            if cue and not any(c in nb for c in cue):
                continue
            seen.add(nk)
            out.append([txt, ''])
        # Prefer explanatory rules over bare-quote notes
        out.sort(key=lambda np: 1 if _is_bare_quote(np[0]) else 0)
        return out

    def attach_notes(item, extra_notes):
        if not extra_notes:
            return
        for np in extra_notes:
            if item['notes'] and _is_bare_quote(item['notes'][0][0]) and not _is_bare_quote(np[0]):
                item['notes'].insert(0, np)
                item['notes'] = item['notes'][:2]
            elif len(item['notes']) < 2:
                item['notes'].append(np)

    # 2. Add identical counterparts (e.g. 15:5 <-> 23:43)
    by_span = {(m['i'], m['n']): m for m in existing_mt}
    if ident_refs:
        ident_refs = sorted(dict.fromkeys(ident_refs))
        span_key = (0, len(QPC[k]))
        if span_key in by_span:
            cur = by_span[span_key]
            seen = {(r['s'], r['a'], r['at']) for r in cur['there']}
            for ref in ident_refs:
                rk = (ref[0], ref[1], 0)
                if rk not in seen and len(cur['there']) < 6:
                    seen.add(rk)
                    cur['there'].append(_make_identical_place(ref, QPC, WHERE))
            cur['score'] = max(cur['score'], 1.0)
        else:
            item = dict(
                i=0,
                n=len(QPC[k]),
                score=1.0,
                here=_make_identical_place(k, QPC, WHERE),
                there=[_make_identical_place(ref, QPC, WHERE) for ref in ident_refs[:6]],
                notes=[],
            )
            attach_notes(item, matching_notes_for(set(ident_refs), _cue_words(item), []))
            existing_mt.append(item)
            by_span[span_key] = item

    # 3. Add differing counterparts via analyse.points() + shared merge_spots()
    groups = {}
    for x in _build_spots(s, a, cands, QPC):
        groups.setdefault((x['i'], x['n']), []).append(x)

    for (i, n), xs in sorted(groups.items()):
        xs.sort(key=lambda x: (-x['score'], x['ref']))
        span_key = (i, n)
        if span_key in by_span:
            cur = by_span[span_key]
            is_ident_open = all(own == 0 for _, own in cur['here']['mid'])
            seen = {(r['s'], r['a'], r['at']) for r in cur['there']}
            for x in xs:
                # Never mix empty-mid gap rows into an identical-opening group (e.g. 38:29 into 14:1 الر)
                if is_ident_open and x['m'] == 0:
                    continue
                rk = (x['ref'][0], x['ref'][1], x['j'])
                if rk not in seen and len(cur['there']) < 6:
                    seen.add(rk)
                    cur['there'].append(row_fn(x['ref'], x['j'], x['m'], set(x['mine'])))
                    cur['score'] = max(cur['score'], x['score'])
        else:
            his_all = {w for x in xs for w in x['his']}
            target_refs = {x['ref'] for x in xs[:4]}
            item = dict(
                i=i,
                n=n,
                score=xs[0]['score'],
                here=row_fn(k, i, n, his_all),
                there=[row_fn(x['ref'], x['j'], x['m'], set(xs[0]['mine'])) for x in xs[:4]],
                notes=[],
            )
            attach_notes(item, matching_notes_for(target_refs, _cue_words(item), []))
            existing_mt.append(item)
            by_span[span_key] = item

    # 4. Attach clean, relevant novel QP v2 notes onto existing groups (promoting rules over bare quotes)
    for m in existing_mt:
        m_refs = {(r['s'], r['a']) for r in m['there']}
        attach_notes(m, matching_notes_for(m_refs, _cue_words(m), m['notes']))

    return existing_mt
