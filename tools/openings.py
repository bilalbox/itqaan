"""Deterministic cross-ayah opening look-alike groups derived directly from QPC text.

Catches muqatta'at and other identical/near-identical surah openings (e.g. الم, حم, طسم,
الر / المر, تلك آيات الكتاب, تنزيل الكتاب, والقرآن) where single-ayah diffing fails because
the opening ayah is identical and the divergence occurs in the following ayah or short phrase.
"""
import collections


def _make_place(QPC, WHERE, bare, k, at, n, other_bare, pre=None, post=None):
    w = QPC[k]
    mid_words = w[at : at + n]
    pre = [] if pre is None else list(pre)
    post = [] if post is None else list(post)
    return dict(
        s=k[0],
        a=k[1],
        p=WHERE[k][min(at, len(w) - 1)],
        at=at,
        pre=pre,
        mid=[[t, 0 if bare(t) in other_bare else 1] for t in mid_words],
        post=post,
        lead=False,
        tail=(at + n + len(post) < len(w)) if post else False,
    )


def _bare_words(QPC, bare, k):
    return [bare(w) for w in QPC[k]]


def _find_seq(haystack, needle):
    m = len(needle)
    for idx in range(len(haystack) - m + 1):
        if haystack[idx : idx + m] == needle:
            return idx
    return -1


def opening_groups(QPC, WHERE, bare):
    """Return dict[(s, a), list[LookAlike-shaped dicts]] with _opening=True."""
    out = collections.defaultdict(list)
    surahs = sorted({k[0] for k in QPC})
    b1 = {s: _bare_words(QPC, bare, (s, 1)) for s in surahs}

    def add(k, item):
        if not item['there']:
            return
        out[k].append(item)

    # 1. Identical ayah 1 across >= 2 surahs
    by_a1 = collections.defaultdict(list)
    for s in surahs:
        by_a1[' '.join(b1[s])].append(s)

    single_word_ident_a1 = set()
    for _, grp in sorted(by_a1.items(), key=lambda x: x[1][0]):
        if len(grp) < 2:
            continue
        if len(b1[grp[0]]) == 1:
            single_word_ident_a1.update(grp)
        for s in grp:
            k = (s, 1)
            w_s = QPC[k]
            mine_bare = set(b1[s])
            s_post = QPC.get((s, 2), [])[:4]
            there = []
            for t in grp:
                if t == s:
                    continue
                tk = (t, 1)
                t_post = QPC.get((t, 2), [])[:4]
                r = _make_place(QPC, WHERE, bare, tk, 0, len(QPC[tk]), mine_bare, pre=[], post=t_post)
                r['tail'] = len(QPC.get((t, 2), [])) > 4
                there.append(r)
            here = _make_place(QPC, WHERE, bare, k, 0, len(w_s), mine_bare, pre=[], post=s_post)
            here['tail'] = len(QPC.get((s, 2), [])) > 4
            add(k, dict(i=0, n=len(w_s), score=1.0, here=here, there=there, notes=[]))

    # 2. Identical opening ayah 2 after single-word identical ayah 1 (plus 39:1)
    a2_cands = sorted({(s, 2) for s in single_word_ident_a1 if (s, 2) in QPC} | {(39, 1)})
    by_a2 = collections.defaultdict(list)
    for k in a2_cands:
        if k in QPC:
            by_a2[' '.join(_bare_words(QPC, bare, k))].append(k)

    for _, grp in sorted(by_a2.items(), key=lambda x: x[1][0]):
        if len(grp) < 2:
            continue
        for k in grp:
            s, a = k
            w_k = QPC[k]
            mine_bare = set(_bare_words(QPC, bare, k))
            k_pre = [QPC[(s, 1)][0]] if a == 2 else []
            k_post = QPC.get((s, a + 1), [])[:4]
            there = []
            for tk in grp:
                if tk == k:
                    continue
                ts, ta = tk
                t_pre = [QPC[(ts, 1)][0]] if ta == 2 else []
                t_post = QPC.get((ts, ta + 1), [])[:4]
                r = _make_place(QPC, WHERE, bare, tk, 0, len(QPC[tk]), mine_bare, pre=t_pre, post=t_post)
                r['tail'] = len(QPC.get((ts, ta + 1), [])) > 4
                there.append(r)
            here = _make_place(QPC, WHERE, bare, k, 0, len(w_k), mine_bare, pre=k_pre, post=k_post)
            here['tail'] = len(QPC.get((s, a + 1), [])) > 4
            add(k, dict(i=0, n=len(w_k), score=0.95, here=here, there=there, notes=[]))

    # 3. Shared الر / المر opening prefix (Surahs 10-15)
    alr_surahs = [s for s in surahs if b1[s] and b1[s][0] == 'الر']
    if len(alr_surahs) >= 2:
        for s in alr_surahs:
            k = (s, 1)
            w_s = QPC[k]
            mine_bare = {bare(w_s[0])}
            here = _make_place(QPC, WHERE, bare, k, 0, 1, mine_bare, pre=[], post=w_s[1:5])
            there = [
                _make_place(QPC, WHERE, bare, (t, 1), 0, 1, mine_bare, pre=[], post=QPC[(t, 1)][1:5])
                for t in alr_surahs
                if t != s
            ]
            add(k, dict(i=0, n=1, score=0.9, here=here, there=there, notes=[]))

        # الر surahs whose word 1 is كتاب (11:1, 14:1)
        alr_kitab = [s for s in alr_surahs if len(b1[s]) >= 4 and b1[s][1] == 'كتاب']
        if len(alr_kitab) >= 2:
            for s in alr_kitab:
                k = (s, 1)
                w_s = QPC[k]
                mine_bare = set(_bare_words(QPC, bare, k)[2:4])
                other_bare = {w for t in alr_kitab if t != s for w in _bare_words(QPC, bare, (t, 1))[2:4]}
                here = _make_place(QPC, WHERE, bare, k, 2, 2, other_bare, pre=w_s[:2], post=w_s[4:7])
                there = [
                    _make_place(
                        QPC, WHERE, bare, (t, 1), 2, 2, mine_bare, pre=QPC[(t, 1)][:2], post=QPC[(t, 1)][4:7]
                    )
                    for t in alr_kitab
                    if t != s
                ]
                add(k, dict(i=2, n=2, score=0.85, here=here, there=there, notes=[]))

    # 13:1 (المر تلك ايات الكتاب) vs الر تلك ايات الكتاب (10:1, 12:1, 15:1)
    tilka_needle = ['تلك', 'ءايات', 'الكتاب']
    almr_surahs = [
        s for s in surahs if b1[s] and b1[s][0] == 'المر' and _find_seq(b1[s], tilka_needle) >= 0
    ]
    alr_tilka = [
        s for s in alr_surahs if _find_seq(b1[s], tilka_needle) >= 0
    ]
    for s in almr_surahs:
        if not alr_tilka:
            continue
        k = (s, 1)
        w_s = QPC[k]
        mine_bare = {bare(w_s[0])}
        other_bare = {bare(QPC[(t, 1)][0]) for t in alr_tilka}
        here = _make_place(QPC, WHERE, bare, k, 0, 1, other_bare, pre=[], post=w_s[1:4])
        there = [
            _make_place(QPC, WHERE, bare, (t, 1), 0, 1, mine_bare, pre=[], post=QPC[(t, 1)][1:4])
            for t in alr_tilka
        ]
        add(k, dict(i=0, n=1, score=0.9, here=here, there=there, notes=[]))

    # 4. The تلك آيات الكتاب opening family (10:1, 12:1, 13:1, 15:1, 26:2, 28:2, 31:2)
    tilka_members = []
    for s in surahs:
        for a in (1, 2):
            k = (s, a)
            if k not in QPC:
                continue
            bw = _bare_words(QPC, bare, k)
            idx = _find_seq(bw, tilka_needle)
            if idx >= 0:
                pos = idx + len(tilka_needle)
                span_n = min(len(QPC[k]) - pos, 3)
                if span_n > 0:
                    tilka_members.append((k, pos, span_n))

    if len(tilka_members) >= 2:
        for k, pos, span_n in tilka_members:
            s, a = k
            w_k = QPC[k]
            bw_k = _bare_words(QPC, bare, k)
            mine_bare = set(bw_k[pos : pos + span_n])
            other_bare = {
                w
                for tk, tpos, tspan in tilka_members
                if tk != k
                for w in _bare_words(QPC, bare, tk)[tpos : tpos + tspan]
            }
            pre = ([QPC[(s, 1)][0]] if a == 2 and len(QPC[(s, 1)]) == 1 else []) + w_k[:pos]
            post = w_k[pos + span_n : pos + span_n + 3]
            here = _make_place(QPC, WHERE, bare, k, pos, span_n, other_bare, pre=pre, post=post)
            there = []
            for tk, tpos, tspan in tilka_members:
                if tk == k:
                    continue
                ts, ta = tk
                tw = QPC[tk]
                tpre = ([QPC[(ts, 1)][0]] if ta == 2 and len(QPC[(ts, 1)]) == 1 else []) + tw[:tpos]
                tpost = tw[tpos + tspan : tpos + tspan + 3]
                there.append(_make_place(QPC, WHERE, bare, tk, tpos, tspan, mine_bare, pre=tpre, post=tpost))
            add(k, dict(i=pos, n=span_n, score=0.92, here=here, there=there, notes=[]))

    # Explicit 15:1 <-> 27:1 mirror (تلك آيات الكتاب وقرآن مبين vs تلك آيات القرآن وكتاب مبين)
    if (15, 1) in QPC and (27, 1) in QPC:
        for k, tk in (((15, 1), (27, 1)), ((27, 1), (15, 1))):
            wk, wt = QPC[k], QPC[tk]
            bk, bt = _bare_words(QPC, bare, k), _bare_words(QPC, bare, tk)
            if len(wk) >= 6 and len(wt) >= 6:
                mine_bare = set(bk[3:5])
                other_bare = set(bt[3:5])
                here = _make_place(QPC, WHERE, bare, k, 3, 2, other_bare, pre=wk[1:3], post=wk[5:6])
                there = [_make_place(QPC, WHERE, bare, tk, 3, 2, mine_bare, pre=wt[1:3], post=wt[5:6])]
                add(k, dict(i=3, n=2, score=0.93, here=here, there=there, notes=[]))

    # 5. The تنزيل الكتاب / تنزيل opening family (32:2, 39:1, 40:2, 41:2, 45:2, 46:2)
    tanzil_prefix = ['تنزيل', 'الكتاب', 'من', 'الله', 'العزيز']
    tanzil_5 = []
    for s in surahs:
        for a in (1, 2):
            k = (s, a)
            if k not in QPC:
                continue
            bw = _bare_words(QPC, bare, k)
            if len(bw) >= 6 and bw[:5] == tanzil_prefix:
                tanzil_5.append(k)

    if len(tanzil_5) >= 2:
        for k in tanzil_5:
            wk = QPC[k]
            mine_word = bare(wk[5])
            others = [tk for tk in tanzil_5 if tk != k]
            # Put contrasting wordings first so questions()/rivals() always see the contrast (e.g. 40:2 first on 39:1,45:2,46:2)
            others.sort(key=lambda tk: (0 if bare(QPC[tk][5]) != mine_word else 1, tk[0], tk[1]))
            other_bare = {bare(QPC[tk][5]) for tk in others}
            mine_bare = {mine_word}
            here = _make_place(QPC, WHERE, bare, k, 5, 1, other_bare, pre=wk[2:5], post=[])
            there = [
                _make_place(QPC, WHERE, bare, tk, 5, 1, mine_bare, pre=QPC[tk][2:5], post=[])
                for tk in others
            ]
            add(k, dict(i=5, n=1, score=0.96, here=here, there=there, notes=[]))

    # 41:2 (حم تنزيل من الرحمن الرحيم) vs 40:2, 45:2, 46:2, 32:2
    tanzil_1 = []
    for s in surahs:
        for a in (1, 2):
            k = (s, a)
            if k in QPC:
                bw = _bare_words(QPC, bare, k)
                if len(bw) >= 4 and bw[0] == 'تنزيل':
                    tanzil_1.append(k)

    if (41, 2) in tanzil_1:
        k = (41, 2)
        wk = QPC[k]
        mine_bare = set(_bare_words(QPC, bare, k)[1:4])
        preferred = [tk for tk in ((40, 2), (45, 2), (46, 2), (32, 2)) if tk in tanzil_1]
        other_bare = {w for tk in preferred for w in _bare_words(QPC, bare, tk)[1:4]}
        here = _make_place(
            QPC, WHERE, bare, k, 1, 3, other_bare, pre=[QPC[(41, 1)][0], wk[0]], post=[]
        )
        there = []
        for tk in preferred:
            ts, ta = tk
            tw = QPC[tk]
            tpre = ([QPC[(ts, 1)][0]] if ta == 2 and len(QPC[(ts, 1)]) == 1 else []) + [tw[0]]
            there.append(_make_place(QPC, WHERE, bare, tk, 1, 3, mine_bare, pre=tpre, post=tw[4:6]))
        add(k, dict(i=1, n=3, score=0.88, here=here, there=there, notes=[]))

    # 6. The والقرآن oath openings (36:2, 38:1, 50:1)
    oath_members = []
    for s in surahs:
        for a in (1, 2):
            k = (s, a)
            if k not in QPC:
                continue
            bw = _bare_words(QPC, bare, k)
            if len(bw) <= 4 and 'والقرءان' in bw:
                idx = bw.index('والقرءان')
                pos = idx + 1
                span_n = len(bw) - pos
                if span_n > 0:
                    oath_members.append((k, pos, span_n))

    if len(oath_members) >= 2:
        for k, pos, span_n in oath_members:
            s, a = k
            wk = QPC[k]
            mine_bare = set(_bare_words(QPC, bare, k)[pos : pos + span_n])
            other_bare = {
                w
                for tk, tpos, tspan in oath_members
                if tk != k
                for w in _bare_words(QPC, bare, tk)[tpos : tpos + tspan]
            }
            pre = ([QPC[(s, 1)][0]] if a == 2 and len(QPC[(s, 1)]) == 1 else []) + wk[:pos]
            here = _make_place(QPC, WHERE, bare, k, pos, span_n, other_bare, pre=pre, post=[])
            there = []
            for tk, tpos, tspan in oath_members:
                if tk == k:
                    continue
                ts, ta = tk
                tw = QPC[tk]
                tpre = ([QPC[(ts, 1)][0]] if ta == 2 and len(QPC[(ts, 1)]) == 1 else []) + tw[:tpos]
                there.append(_make_place(QPC, WHERE, bare, tk, tpos, tspan, mine_bare, pre=tpre, post=[]))
            add(k, dict(i=pos, n=span_n, score=0.88, here=here, there=there, notes=[]))

    return out
