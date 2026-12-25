// PROTOTYPE, throwaway. Three ways to raise word / ayah / look-alike help from a bare mushaf page.
// Settings are kept in localStorage; everything else is in memory. #sheet, #card, #fold (keys 1 2 3) override the saved notes style.

import { swapsOf } from './listen/engine.js';
import { lab, start as startLab, listenTo, rest } from './listen/quranlab.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const wait = ms => new Promise(r => setTimeout(r, ms));
const mushaf = $('#mushaf'), surface = $('#surface'), chooser = $('#chooser'), strip = $('#strip'), back = $('#back'), settings = $('#settings'), bar = $('#bar'), tip = $('#tip');
const chev = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';

const VARIANTS = ['sheet', 'card', 'fold'];
const HOLD = 340, SLOP = 9;
// want: the facet the reader last looked at. facet: the one on screen (they differ when a word has no look-alikes)
const S = { v: 0, sel: null, want: 'word', facet: 'word', en: false, tajwid: false, theme: '', marks: true, vowels: false, test: false, results: new Map(), review: false, shown: new Set(), said: new Set(), check: new Map(), trail: null, page: 9 };

const KEEP = ['v', 'want', 'en', 'tajwid', 'theme', 'marks', 'vowels'], STORE = 'itqaan-prototype';
try { const o = JSON.parse(localStorage.getItem(STORE)) ?? {}; for (const k of KEEP) if (typeof o[k] === typeof S[k]) S[k] = o[k]; } catch {}
if (!VARIANTS[S.v]) S.v = 0; if (!['word', 'ayah', 'similar'].includes(S.want)) S.want = 'word';
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(KEEP.map(k => [k, S[k]])))); } catch {} };
// Words the reader keeps missing: "2:58/5" -> [strength 1 to 3, times missed, day of the last miss]
const WEAK = 'itqaan-weak-words'; let weak = {};
try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(WEAK)) ?? {})) if (/^\d+:\d+\/\d+$/.test(k) && Array.isArray(v) && v[0] >= 1 && v[0] <= 3) weak[k] = [v[0] | 0, v[1] | 0 || 1, String(v[2] ?? '')]; } catch {}
const keepWeak = () => { try { localStorage.setItem(WEAK, JSON.stringify(weak)); } catch {} };
const seen = f => { S.facet = f; if (S.want !== f) { S.want = f; save(); } };

const T = {
  ar: { word: 'الكلمة', ayah: 'الآية', similar: 'المتشابه', root: 'الجذر', raghib: 'المفردات للراغب', meaning: 'المعنى', irab: 'الإعراب', full: 'إعراب الآية كاملة',
    rule: 'الضابط', why: 'التوجيه', others: 'مواضع أخرى في الآية', test: 'اختبار المتشابه', review: 'مراجعة', done: 'إنهاء', plus: 'اكشف الآية التالية', minus: 'أخفِ آخر آية', upTo: 'اكشف إلى هنا', from: 'أخفِ من هنا', listen: 'استمع إلى تلاوتي', listening: 'أوقف الاستماع', listenTip: 'اتلُ، وستظهر الكلمات كلما نطقتها. صوتك لا يغادر جهازك.', listenTipV: 'اتلُ، وستظهر الكلمات كلما نطقتها. صوتك لا يغادر جهازك إلا إن اخترت مشاركته.', vowels: 'تدقيق الحركات', vowelsHint: 'ينبّهك إلى حركة تغيّرت، بعد كل آية، وقد يخطئ. يُحمَّل ٥٥ م.ب من Quran Lab، وتصلها أعداد استخدام مجهولة.', vowelsGet: n => `يُحمَّل… ${arNum(n)}٪`, vowelsSlow: 'متوقف الآن: هذا الجهاز لا يلحق بتلاوتك. وبقية الاستماع تعمل.', vowelsFail: 'تعذّر تحميله. وبقية الاستماع تعمل.', here: 'وهي هنا', vowelAt: r => `راجع حركةً في ${r}`, getting: n => `يُجهَّز الاستماع لأول مرة… ${arNum(n)}٪`, noMic: 'الميكروفون غير متاح هنا', noEar: 'تعذّر بدء الاستماع', unheard: 'لم أسمع هذه الكلمة بوضوح', heardAs: 'كأنّي سمعت', fine: 'قلتُها صحيحة', weakT: 'كلمات تتعثّر فيها', weakHint: 'تُظلَّل تلقائيًا حين تلمحها أو تخطئ فيها، ويخفّ التظليل كلما أتقنتها', weakTip: 'ستبقى هذه الكلمة مظلّلة إلى أن تتقنها', unmark: 'أزل العلامة', clear: 'امسح الكل', sure: 'اضغط ثانيةً للمسح', none: 'لا شيء بعد', tip: 'المس كلمةً لتلمحها، أو رقم الآية لكشفها كلها', night: 'ليلي', day: 'نهاري', auto: 'تلقائي', theme: 'المظهر', tajwidOff: 'تُخفى أثناء الاختبار', settings: 'الإعدادات', close: 'إغلاق', lang: 'اللغة', notes: 'الحاشية', notesHint: 'أين تظهر الفوائد عند الضغط على كلمة', sheet: 'أسفل الصفحة', card: 'بجوار الكلمة', fold: 'بين السطور', tajwid: 'ألوان التجويد', sources: 'المصادر', nothing: 'بلا زيادة',
    hint: 'اضغط مطوّلًا على أي كلمة', srcW: 'المصدر: معاني الكلمات، مركز تفسير', srcA: 'المختصر في تفسير القرآن الكريم · الإعراب: مركز تفسير', srcS: 'الضوابط منقولة عن Quranpedia' },
  en: { word: 'Word', ayah: 'Ayah', similar: 'Similar', root: 'Root', raghib: 'al-Rāghib, al-Mufradāt', meaning: 'Meaning', irab: 'Iʿrāb', full: 'Iʿrāb of the whole ayah',
    rule: 'Rule', why: 'Why they differ', others: 'Elsewhere in this ayah', test: 'Look-alike test', review: 'Murājaʿah', done: 'Done', plus: 'Reveal the next ayah', minus: 'Hide the last ayah', upTo: 'Reveal up to here', from: 'Hide from here', listen: 'Listen to my recitation', listening: 'Stop listening', listenTip: 'Recite, and the words appear as you say them. Your voice stays on this device.', listenTipV: 'Recite, and the words appear as you say them. Your voice stays on this device unless you choose to share it.', vowels: 'Vowel check', vowelsHint: 'Points out changed vowels after each ayah. It can be wrong. Downloads 55 MB from Quran Lab, which gets anonymous usage counts.', vowelsGet: n => `Downloading… ${n}%`, vowelsSlow: 'Paused: this device can’t keep up with you. The rest of listening still works.', vowelsFail: 'It couldn’t load. The rest of listening still works.', here: 'Here it is', vowelAt: r => `Check a vowel in ${r}`, getting: n => `Getting ready to listen, first time only… ${n}%`, noMic: 'The microphone isn’t available here', noEar: 'Listening couldn’t start', unheard: 'I didn’t hear this word clearly', heardAs: 'It sounded like', fine: 'I said it right', weakT: 'Words you miss', weakHint: 'Shaded when you peek or slip, and fading as you get them right', weakTip: 'This word stays shaded until you master it', unmark: 'Remove mark', clear: 'Clear all', sure: 'Tap again to clear', none: 'None yet', tip: 'Tap a word to peek, or an ayah number to show the whole ayah', night: 'Night', day: 'Day', auto: 'Auto', theme: 'Appearance', tajwidOff: 'Hidden during a test', settings: 'Settings', close: 'Close', lang: 'Language', notes: 'Notes', notesHint: 'Where they appear when you hold a word', sheet: 'Foot of the page', card: 'Beside the word', fold: 'Between the lines', tajwid: 'Tajwīd colours', sources: 'Sources', nothing: 'nothing added',
    hint: 'Press and hold any word', srcW: 'Word meanings: Tafsir Center, Quranic Arabic Corpus', srcA: 'al-Mukhtaṣar fī Tafsīr · Iʿrāb: Tafsir Center', srcS: 'Rules quoted from Quranpedia' },
};
const t = k => T[S.en ? 'en' : 'ar'][k];
const num = n => S.en ? String(n) : n.toLocaleString('ar-EG', { useGrouping: false });
const words = n => S.en ? `${n} word${n > 1 ? 's' : ''}` : n === 1 ? 'كلمة واحدة' : n === 2 ? 'كلمتان' : `${num(n)} ${n % 100 >= 3 && n % 100 <= 10 ? 'كلمات' : 'كلمة'}`;
const missedN = n => S.en ? `Missed ${n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`}` : `تعثّرت فيها ${n === 1 ? 'مرة واحدة' : n === 2 ? 'مرتين' : `${num(n)} ${n % 100 >= 3 && n % 100 <= 10 ? 'مرات' : 'مرة'}`}`;
const arNum = n => n.toLocaleString('ar-EG', { useGrouping: false });

// ---------------------------------------------------------------- data + fonts
let INDEX; const cache = new Map(), fonts = new Map();
const pageData = p => cache.get(p) ?? cache.set(p, fetch(`data/p${p}.json`).then(r => r.json())).get(p);
function font(name, file) {
  if (!fonts.has(name)) fonts.set(name, fetch(`fonts/${file}.woff2`).then(r => r.arrayBuffer())
    .then(b => new FontFace(name, b, name === 'Naskh' ? { weight: '400 700' } : name === 'Literata' ? { weight: '400 600' } : {}).load()).then(f => document.fonts.add(f)));
  return fonts.get(name);
}
// Tajwid pages: our shades for the 16 colours of the font
const LEGEND = [ // palette slot, light, night, Arabic, English
  [3, '#a30d0d', '#ff5c50', 'مدّ لازم ٦ حركات', 'Madd, 6 counts'], [9, '#e3201b', '#ff9a94', 'مدّ ٤ أو ٥ حركات', 'Madd, 4 or 5'],
  [4, '#d9650a', '#ff9f4a', 'مدّ ٢ أو ٤ أو ٦', 'Madd, 2, 4 or 6'], [5, '#a57c00', '#e6c65a', 'مدّ حركتان', 'Madd, 2 counts'],
  [6, '#0b8a1c', '#4fce6b', 'غنّة وإخفاء', 'Ghunnah, ikhfāʾ'], [8, '#1486d8', '#53cdf5', 'قلقلة', 'Qalqalah'],
  [7, '#3440d0', '#8fa2ff', 'تفخيم', 'Heavy letter'], [15, '#8d8f88', '#858b83', 'إدغام أو لا يُلفظ', 'Merged or silent'],
];
const palette = night => { const c = Array(16).fill(night ? '#ebe6d9' : '#12110d'); for (const [i, a, b] of LEGEND) c[i] = night ? b : a;
  c[1] = c[2] = c[15]; c[14] = night ? '#858b83' : '#8d8f88'; // 14: the box round a vowel that changes at a waqf
  c[10] = c[11] = night ? '#5fcab5' : '#0a6a5c'; c[12] = night ? '#1f3a35' : '#dcebe4'; return c; };
function tajwidFont(p) { // the font files stay as their makers released them (their terms): the colours are CSS
  const name = `T${p}`; if (!fonts.has(name)) for (const M of ['T', 'N']) shades.insertRule(`@font-palette-values --${M}{font-family:${name};override-colors:${palette(M === 'N').map((c, i) => `${i} ${c}`)}}`);
  return font(name, `t${p}`);
}
const shades = document.head.appendChild(document.createElement('style')).sheet;
// Can this browser recolour a font? Draws a tiny one of ours, black in the file and white by CSS. Where it cannot, night keeps the plain page: the font's own day colours would be black on black.
async function recolours() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><style>@font-face{font-family:C;src:url(data:font/woff2;base64,d09GMgABAAAAAAEEAAwAAAAAArwAAAC3AAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIhgjEgZgADQKSEwBNgIkAwgLCAAEIAU8ByAb5wEYLgrsZuIMtQfshCAZ/gkw8fS2cG92PhQCaSG5+BqFRdSaE8KiFGtcE32Kpw0g0euVVHD+J365wXFEAa6yw4oTTBhPvCaw51CkKLv2QwRXHCKIBSKCK3hqd/RihAF+R5zOgiPgrmGhOFRwGHeMEZxP2LMAKHhF8YkbYEBEZiaXb9htm10QhK+/j7v1W7vh/5cedzfUAqEbxQDudAOCGgELgGz8CIggYImozLtYlo9V5sHDkgUAAAA=)}@font-palette-values --c{font-family:C;override-colors:0 #fff}text{font:8px C;font-palette:--c}</style><path fill="red" d="M0 0h8v8H0z"/><text y="8">x</text></svg>`;
  try {
    for (let i = 0; i < 6; i++) { // still red: the tiny font was not ready for this drawing
      const im = new Image(); im.src = 'data:image/svg+xml,' + encodeURIComponent(svg); await im.decode(); const c = document.createElement('canvas').getContext('2d'); c.drawImage(im, 0, 0); const [r, g] = c.getImageData(4, 4, 1, 1).data;
      if (r < 128) return false; if (g > 128) return true; await new Promise(ok => setTimeout(ok, 40));
    }
  } catch {} return false;
}
const canShade = await recolours();
const mode = () => !S.tajwid || S.test ? 'P' : !dark() ? 'T' : canShade ? 'N' : 'P'; // plain (always so in a test: the colours give the words away), tajwid, tajwid at night
const pageFont = (M, p) => M === 'P' ? font(`P${p}`, `p${p}`) : tajwidFont(p), face = (M, p) => M === 'P' ? `font-family:P${p}` : `font-family:T${p};font-palette:--${M}`;
const suraName = n => INDEX.surahs[n - 1][S.en ? 1 : 0];
const ref = r => `${suraName(r.s)} ${num(r.a)}`;

// ---------------------------------------------------------------- pages
const JUZ = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر', 'الثامن عشر', 'التاسع عشر', 'العشرون', 'الحادي والعشرون', 'الثاني والعشرون', 'الثالث والعشرون', 'الرابع والعشرون', 'الخامس والعشرون', 'السادس والعشرون', 'السابع والعشرون', 'الثامن والعشرون', 'التاسع والعشرون', 'الثلاثون'];
function buildPager() {
  const have = new Map(INDEX.pages.map(x => [x.p, x])), all = new Set();
  for (const p of have.keys()) { all.add(p); all.add(p % 2 ? p + 1 : p - 1); }
  mushaf.innerHTML = [...all].sort((a, b) => a - b).map(p => {
    const x = have.get(p);
    return `<section class="page ${p % 2 ? 'odd' : 'even'} ${x ? '' : 'blank'}" data-p="${p}"><div class="paper">${x
      ? `<div class="head"><span>سورة ${esc(INDEX.surahs[x.s - 1][0])}</span><span>الجزء ${JUZ[x.juz - 1]}</span></div><div class="lines" style="--em:${x.w}"></div>`
      : `<div class="none">هذه الصفحة خارج النموذج الأولي</div>`}<div class="foot"><span>${arNum(p)}</span></div></div></section>`;
  }).join('');
}
const pageEl = p => $(`.page[data-p="${p}"]`);

async function fill(p) {
  const el = pageEl(p), M = mode(); if (!el || el.classList.contains('blank')) return el;
  if (el.mode !== M) { el.mode = M; el.drawn = draw(el, p, M); }
  return el.drawn;
}
async function draw(el, p, M) {
  const [d] = await Promise.all([pageData(p), pageFont(M, p), font('Hafs', 'hafs')]), lw = d.lw;
  const box = $('.lines', el), ns = Object.keys(d.lines).map(Number), last = Math.max(...ns), few = p < 3;
  const by = Object.values(lw).sort((a, b) => b - a), em = by[0] > by[1] * 1.04 ? by[1] : by[0], taj = M !== 'P', grow = taj ? 1.032 : 1; // one freak line must not shrink the page
  // the tajwid font stretches the letters of some lines sideways: bring each back to the width the plain page gives it
  const fit = n => taj ? `width:${d.tw[n]}em;transform:scaleX(${Math.min(em, lw[n] / em < .93 ? lw[n] : em) * grow / d.tw[n]})` : lw[n] > em ? `font-size:${em / lw[n]}em` : '';
  let html = '';
  for (let n = 1; n <= (few ? last : 15); n++) {
    const ln = d.lines[n];
    if (!ln) { // a sura opens in the gap: title line, then basmala (not for al-Fatiha or al-Tawba)
      const next = ns.find(x => x > n), first = next ? d.lines[next].find(w => w[1].endsWith(':1')) : null;
      const s = first ? +first[1].split(':')[0] : +Object.keys(d.v).at(-1).split(':')[0] + 1;
      const prevGap = n > 1 && !d.lines[n - 1];
      if (few && n < (p === 1 ? 1 : 2)) continue;
      if (prevGap || (few && p === 2 && n === 2)) {
        await pageFont(M, 1); const f = await pageData(1);
        if (few) html += `<div class="sura"><span>سورة ${esc(INDEX.surahs[s - 1][0])}</span></div>`;
        html += `<div class="l c" style="${face(M, 1)}">${Object.values(f.lines)[0].slice(0, 4).map(w => `<span class="w deco">${w[0]}</span>`).join(' ')}</div>`;
      } else html += `<div class="sura"><span>سورة ${esc(INDEX.surahs[s - 1][0])}</span></div>`;
      continue;
    }
    html += `<div class="l ${lw[n] / em < .93 ? 'c' : ''}" style="${face(M, p)}"><span class="fit" style="${fit(n)}">${ln.map(([g, k, w]) =>
      `<span class="w ${w < 0 ? 'end' : ''}" data-k="${k}" data-w="${w}"><i>${esc(g)}</i></span>`).join('')}</span></div>`;
  }
  if (el.mode !== M) return el.drawn; // switched again while loading
  box.style.setProperty('--em', em * grow); box.classList.toggle('few', few); box.innerHTML = html; el.dataset.full = 1;
  paintTest(el, d); if (S.review) drawBar(); return el;
}
// words of an ayah that sit on a divergence (an omission belongs to the words either side of it)
const spanOf = m => m.n ? Array.from({ length: m.n }, (_, i) => m.i + i) : [m.i - 1, m.i].filter(x => x >= 0);
const covered = v => new Set(v.mt.flatMap(spanOf));

const wide = () => matchMedia('(min-width:900px) and (min-aspect-ratio:11/10)').matches;
const visible = () => $$('.page', mushaf).filter(e => getComputedStyle(e).display !== 'none');
function near(p) { const v = visible(), i = v.findIndex(e => +e.dataset.p === p); for (const e of [v[i], v[i + 1], v[i - 1], v[i + 2], v[i - 2], v[i + 3]]) if (e) fill(+e.dataset.p); }
function goPage(p, smooth) {
  const anchor = wide() && p % 2 === 0 ? pageEl(p - 1) : pageEl(p); if (!anchor) return;
  S.page = p; near(p);
  const a = anchor.getBoundingClientRect(), m = mushaf.getBoundingClientRect();
  mushaf.scrollTo({ left: mushaf.scrollLeft + a.right - m.right, behavior: smooth && !matchMedia('(prefers-reduced-motion:reduce)').matches ? 'smooth' : 'instant' });
}
function turn(d) { // +1 = next page (to the left)
  const v = visible(), step = wide() ? 2 : 1, cur = wide() && S.page % 2 === 0 ? S.page - 1 : S.page;
  const e = v[v.findIndex(e => +e.dataset.p === cur) + d * step]; if (e) { close(); goPage(+e.dataset.p, true); }
}
let settle;
mushaf.addEventListener('scroll', () => {
  clearTimeout(settle); settle = setTimeout(() => {
    const r = mushaf.getBoundingClientRect();
    const e = visible().find(e => Math.abs(e.getBoundingClientRect().right - r.right) < 4);
    if (e && !(wide() && S.page === +e.dataset.p + 1)) { S.page = +e.dataset.p; near(S.page); }
    drawBar(); if (ear.on === 'on' && !ear.pages.includes(S.page)) aim(true);
  }, 90);
  if (S.sel && !ignoreScroll) close(); hideStrip(); hideChooser();
}, { passive: true });
let ignoreScroll = false;

// ---------------------------------------------------------------- content
const more = (label, html, open) => `<details ${open ? 'open' : ''}><summary>${esc(label)}${chev}</summary>${html}</details>`;
const clip = s => s.length > 620 ? s.slice(0, s.lastIndexOf(' ', 620)) + ' …' : s;

function wordHTML({ d, w, k, wi }, brief) {
  const miss = S.marks && weak[`${k}/${wi}`];
  const root = w.ra ? `<p class="meta"><span>${t('root')}<b lang="ar">${esc([...w.ra.replace(/ا/g, 'أ')].join(' '))}</b></span></p>` : '';
  const r = w.r && d.raghib[w.r];
  const m = (w.m ?? '').replace(/["\u200c]{2,}/g, '"');
  return `<p class="gloss" lang="ar" dir="rtl"><span class="word">${esc(w.t)}</span>&ensp;${esc(m)}</p>
    ${S.en ? `<p class="gloss en-gloss" lang="en" dir="ltr">${esc(w.e)}</p>` : ''}${root}${miss ? `<p class="meta missed"><span>${missedN(miss[1])}</span><button data-unmark>${t('unmark')}</button></p>` : ''}
    ${r ? more(t('raghib'), r.map(x => `<p class="body" lang="ar" dir="rtl">${esc(clip(x))}</p>`).join('')) : ''}${brief ? '' : `<p class="src">${t('srcW')}</p>`}`;
}
function irabHTML({ v, w, wi }) {
  const own = w.i ? `<p class="body" lang="ar" dir="rtl">${esc(w.i)}</p>` : '';
  const all = v.ir.length ? more(t('full'), `<dl lang="ar" dir="rtl">${v.ir.map(([a, b, i]) => `<div class="${i === wi ? 'me' : ''}"><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>`) : '';
  return own + all;
}
const tafsirHTML = ({ v }) => S.en ? `<p class="body" lang="en" dir="ltr">${esc(v.en)}</p>` : `<p class="body" lang="ar" dir="rtl">${esc(v.ma)}</p>`;
const ayahHTML = s => `${tafsirHTML(s)}<h3>${t('irab')}</h3>${irabHTML(s)}<p class="src">${t('srcA')}</p>`;

function rowHTML(r, here) {
  const mix = r.mid.some(x => x[1]) && r.mid.some(x => !x[1]);
  const mid = r.mid.length ? r.mid.map(([x, u]) => `<span class="${u ? 'x' : ''}">${esc(x)}</span>`).join(' ') : `<i class="gap" title="${esc(t('nothing'))}"></i>`;
  const ln = `<span class="ref"><span>${esc(ref(r))}</span>${here ? '' : chev}</span><span class="ln" lang="ar" dir="rtl"><span class="pre"><span>${esc(r.pre.join(' '))}</span></span><span class="mid ${mix ? 'mix' : ''}">${mid}</span><span class="post">${esc(r.post.join(' '))}</span></span>`;
  return here ? `<div class="cr here">${ln}</div>` : `<button class="cr there" data-go="${r.p},${r.s}:${r.a},${r.at},${Math.max(1, r.mid.length)}">${ln}</button>`;
}
const len = r => r.mid.map(x => x[0].replace(/[\u064b-\u065f\u0670\u06d6-\u06ed]/g, '')).join(' ').length;
function spotHTML(m, seen = new Set()) {
  const long = [m.here, ...m.there].some(r => len(r) > 17);
  const notes = m.notes.filter(n => !seen.has(n[0])).map(n => { seen.add(n[0]); return n; });
  return `<div class="spot-item"><div class="cmp ${long ? 'long' : ''}">${rowHTML(m.here, true)}${m.there.map(r => rowHTML(r)).join('')}</div>
    ${notes.slice(0, 1).map(([a, b]) => `<p class="rule" lang="ar" dir="rtl">${/^\s*ال?ض[اوب]*ابط/.test(a) ? '' : `<b>${t('rule')}</b>&ensp;`}${esc(a)}</p>${b ? more(t('why'), `<p class="rule" lang="ar" dir="rtl">${esc(b)}</p>`) : ''}`).join('')}</div>`;
}
function similarHTML({ v, wi }) {
  const seen = new Set(), hit = v.mt.filter(m => spanOf(m).includes(wi)).sort((a, b) => b.score - a.score), rest = v.mt.filter(m => !hit.includes(m));
  const src = v.mt.some(m => m.notes.length) ? `<p class="src">${t('srcS')}</p>` : '';
  if (!hit.length) return rest.map(m => spotHTML(m, seen)).join('') + src;
  return hit.map(m => spotHTML(m, seen)).join('') + (rest.length ? more(`${t('others')} (${num(rest.length)})`, rest.map(m => spotHTML(m, seen)).join('')) : '') + src;
}
const HTML = { word: wordHTML, ayah: ayahHTML, similar: similarHTML };
const facetsOf = s => ['word', 'ayah', ...(s.v.mt.length ? ['similar'] : [])];
const tabs = s => `<div class="tabs" role="tablist">${facetsOf(s).map(f => `<button role="tab" data-f="${f}" class="${f === 'similar' && s.hot ? 'hot' : ''}" aria-selected="${f === S.facet}">${t(f)}</button>`).join('')}</div>`;

// ---------------------------------------------------------------- open / close
async function select(el) {
  const page = el.closest('.page'), d = await pageData(+page.dataset.p), k = el.dataset.k, v = d.v[k];
  let wi = +el.dataset.w; const end = wi < 0; if (end) wi = v.w.length - 1;
  const hot = !end && covered(v).has(wi);
  return { el, page, d, k, v, wi, w: v.w[wi], hot, end };
}
const variant = () => VARIANTS[S.v];
async function open(el, facet) {
  const fresh = !S.sel, prevPage = S.sel?.page;
  if (S.sel && variant() === 'fold') { unfold(); }
  const s = await select(el); S.sel = s;
  hideStrip(); hideChooser(); clearArrive();
  $$('.w.on').forEach(e => e.classList.remove('on')); $$('.w.pressing').forEach(e => e.classList.remove('pressing'));
  if (s.end) $$(`.w[data-k="${s.k}"]`, s.page).forEach(e => e.classList.add('on')); else el.classList.add('on');
  if (facet) seen(facet);
  S.facet = s.end && S.want === 'word' ? 'ayah' : S.want; // an ayah marker is not a word
  if (!facetsOf(s).includes(S.facet)) S.facet = s.end ? 'ayah' : 'word';
  surface.setAttribute('aria-label', s.w.t);
  if (prevPage && prevPage !== s.page) prevPage.classList.remove('spot');
  VIEW[variant()].open(s, fresh);
}
function close() {
  if (!S.sel) return; const s = S.sel; S.sel = null;
  $$('.w.on').forEach(e => e.classList.remove('on')); VIEW[variant()].close(s);
}
const px = (n, v) => surface.style.setProperty(n, v);
const reset = cls => { clearTimeout(reset.t); if (surface.parentNode !== document.body) document.body.insertBefore(surface, chooser); surface.removeAttribute('style'); surface.className = cls; surface.hidden = false; };
const hideSoon = ms => { reset.t = setTimeout(() => { surface.hidden = true; }, ms); };

const VIEW = {
  // A. Sheet: hugs its content at the foot of the screen; swipe between facets, pull up for more, flick down to dismiss.
  sheet: {
    open(s, fresh) {
      const x = s.page.querySelector('.paper').getBoundingClientRect();
      if (fresh || surface.className.indexOf('v-sheet') < 0) reset('v-sheet');
      px('--x', `${x.left + x.width / 2}px`);
      if (innerWidth < 600) surface.style.marginLeft = `${-innerWidth / 2}px`;
      surface.innerHTML = `<div class="grab">${tabs(s)}</div><div class="panes">${facetsOf(s).map(f => `<div class="pane" data-f="${f}"><div>${HTML[f](s)}</div></div>`).join('')}</div>`;
      const panes = $('.panes', surface);
      this.jump(false);
      let tm; panes.addEventListener('scroll', () => { clearTimeout(tm); tm = setTimeout(() => {
        const r = panes.getBoundingClientRect(), p = $$('.pane', panes).find(p => Math.abs(p.getBoundingClientRect().left - r.left) < 6);
        if (p && p.dataset.f !== S.facet) { seen(p.dataset.f); this.mark(); if (!this.full) this.rest(); }
      }, 60); }, { passive: true });
      if (fresh) { this.full = false; surface.offsetHeight; } this.rest();
    },
    mark() { $$('[role=tab]', surface).forEach(b => b.setAttribute('aria-selected', b.dataset.f === S.facet)); },
    jump(smooth) { const p = $(`.pane[data-f=${S.facet}]`, surface), c = p.parentNode; c.scrollTo({ left: c.scrollLeft + p.getBoundingClientRect().right - c.getBoundingClientRect().right, behavior: smooth ? 'smooth' : 'instant' }); },
    facet() { this.mark(); this.jump(true); if (!this.full) this.rest(); },
    low() { const p = $(`.pane[data-f=${S.facet}] > div`, surface); return Math.min($('.grab', surface).offsetHeight + p.offsetHeight + 26, innerHeight * .46); },
    rest() { // settle at the current detent and lift the page if the pressed line would be covered
      if (!S.sel) return; const H = surface.offsetHeight, h = this.full ? H : this.low(); this.h = h;
      surface.style.transition = ''; surface.style.transform = `translateY(${H - h}px)`; surface.classList.toggle('full', this.full);
      const line = S.sel.el.closest('.l').getBoundingClientRect(), cur = new DOMMatrix(getComputedStyle(mushaf).transform).m42;
      const over = line.bottom - cur + 14 - (innerHeight - (this.full ? this.low() : h)); mushaf.style.transform = over > 0 ? `translateY(${-over}px)` : '';
    },
    drag(dy) { const H = surface.offsetHeight; surface.style.transition = 'none'; surface.style.transform = `translateY(${Math.max(0, H - this.h + dy)}px)`; },
    drop(dy, vy) {
      if (vy > .5 || dy > Math.min(110, this.h * .35)) { if (this.full && dy < this.h * .5 && vy < 1.4) this.full = false; else return close(); }
      else if (vy < -.4 || dy < -50) this.full = true;
      this.rest();
    },
    close() { mushaf.style.transform = ''; surface.style.transition = ''; surface.style.transform = ''; this.full = false; hideSoon(380); },
  },
  // B. Card: one thing at a time beside the word, the rest of the page steps back.
  card: {
    open(s, fresh) {
      if (fresh || surface.className.indexOf('v-card') < 0) reset('v-card');
      $$('.w.ayah').forEach(e => e.classList.remove('ayah')); s.page.classList.add('spot'); $$(`.w[data-k="${s.k}"]`, s.page).forEach(e => e.classList.add('ayah'));
      this.draw(fresh);
    },
    draw(fresh) {
      const s = S.sel, before = surface.offsetHeight, old = surface.style.height; surface.style.height = '';
      surface.innerHTML = `<div class="scroll">${HTML[S.facet](s)}</div>${tabs(s)}`;
      const r = s.el.getBoundingClientRect(), l = s.el.closest('.l').getBoundingClientRect(), W = surface.offsetWidth;
      const below = innerHeight - l.bottom - 14, above = l.top - 44, want = Math.min(surface.scrollHeight, innerHeight * .58);
      const up = below < want && above > below, h = Math.min(want, up ? above : below);
      const x = Math.max(10, Math.min(innerWidth - W - 10, r.left + r.width / 2 - W / 2));
      px('--x', `${x}px`); px('--ox', `${r.left + r.width / 2 - x}px`); px('--oy', up ? '100%' : '0%');
      if (!fresh && old) { surface.style.height = `${before}px`; surface.offsetHeight; }
      surface.style.top = `${up ? l.top - 6 - h : l.bottom + 6}px`; surface.style.height = `${h}px`;
      surface.offsetHeight; surface.classList.add('in');
    },
    facet() { this.draw(false); },
    close(s) { s.page.classList.remove('spot'); surface.classList.remove('in'); hideSoon(180); },
  },
  // C. Fold: the page parts at the pressed line and everything about the word is written in the gap, scrolled to what was last read.
  fold: {
    open(s) {
      reset('v-fold'); const paper = $('.paper', s.page); paper.append(surface);
      const similar = s.v.mt.length ? `<section data-f="similar"><h3>${t('similar')}</h3>${similarHTML(s)}</section>` : '';
      surface.innerHTML = `<section data-f="word">${wordHTML(s, true)}</section><section data-f="ayah"><h3>${t('meaning')}</h3>${tafsirHTML(s)}</section><section data-f="ayah"><h3>${t('irab')}</h3>${irabHTML(s)}</section>${similar}`;
      const P = paper.getBoundingClientRect(), L = s.el.closest('.l'), l = L.getBoundingClientRect(), y = l.bottom - P.top;
      surface.style.height = 'auto'; const h = Math.min(surface.offsetHeight, P.height * .54); surface.style.height = '';
      const lineH = l.height, tail = s.page.querySelector('.lines').lastElementChild === L ? 0 : lineH * 1.4, up = Math.max(0, Math.min(y + h + tail - P.height, y - lineH - 34));
      px('--y', `${y - up}px`); px('--fh', `${h}px`); px('--cut', `${h ? up / h * 100 : 0}%`);
      surface.offsetHeight; surface.classList.add('in');
      surface.scrollTop = S.facet === 'word' ? 0 : $(`section[data-f=${S.facet}]`, surface).offsetTop - 26; this.at = surface.scrollTop; // the line above stays in view: there is more up there
      const rows = $$('.l,.sura', s.page), at = rows.indexOf(L);
      rows.forEach((e, i) => { e.style.transform = `translateY(${i <= at ? -up : h - up}px)`; });
      $('.head', s.page).style.opacity = up ? 0 : ''; $('.foot', s.page).style.opacity = 0;
    },
    facet() {},
    read() { // whichever section the scroll position points at is what is being read
      const el = surface, max = el.scrollHeight - el.clientHeight; if (!S.sel || max < 8 || Math.abs(el.scrollTop - this.at) < 12) return; this.at = -99;
      const y = el.scrollTop + el.clientHeight * el.scrollTop / max, sec = $$('section', el).findLast(x => x.offsetTop <= y + 14); if (sec) seen(sec.dataset.f);
    },
    close(s) { surface.classList.remove('in'); s.page.querySelectorAll('.l,.sura').forEach(e => { e.style.transform = ''; }); $('.head', s.page).style.opacity = ''; $('.foot', s.page).style.opacity = ''; hideSoon(460); },
  },
};
function unfold() { const s = S.sel; $$('.l,.sura', s.page).forEach(e => { e.style.transition = 'none'; e.style.transform = ''; }); s.page.offsetHeight; $$('.l,.sura', s.page).forEach(e => { e.style.transition = ''; }); $('.head', s.page).style.opacity = ''; $('.foot', s.page).style.opacity = ''; }

surface.addEventListener('click', e => {
  const tab = e.target.closest('[role=tab]'); if (tab) { seen(tab.dataset.f); VIEW[variant()].facet(); return; }
  if (e.target.closest('[data-unmark]')) { delete weak[`${S.sel.k}/${S.sel.wi}`]; keepWeak(); $$('.missed', surface).forEach(p => p.remove()); repaint(); if (variant() === 'sheet' && !VIEW.sheet.full) VIEW.sheet.rest(); return; }
  const go = e.target.closest('[data-go]'); if (go) jump(go.dataset.go);
});
surface.addEventListener('scroll', () => { if (variant() === 'fold') VIEW.fold.read(); }, { passive: true });
surface.addEventListener('toggle', e => { // grow with what was just opened
  if (!S.sel) return; const v = variant();
  if (v === 'sheet' && !VIEW.sheet.full && e.target.open) { VIEW.sheet.full = true; VIEW.sheet.rest(); }
  if (v === 'card') { const s = $('.scroll', surface); surface.style.height = ''; const n = Math.min(surface.scrollHeight, innerHeight * .58), top = parseFloat(surface.style.top), up = surface.style.getPropertyValue('--oy') === '100%', l = S.sel.el.closest('.l').getBoundingClientRect(); const h = Math.min(n, up ? l.top - 44 : innerHeight - top - 14); surface.style.height = `${h}px`; if (up) surface.style.top = `${l.top - 6 - h}px`; if (e.target.open) s.scrollTo({ top: e.target.offsetTop - 12, behavior: 'smooth' }); }
}, true);

// sheet drag: touch anywhere, mouse on the grab area
let g = null;
const gStart = (y, x, target) => { if (variant() !== 'sheet' || !S.sel) return; g = { y, x, t: performance.now(), ly: y, vy: 0, on: false, pane: target.closest('.pane'), grab: !!target.closest('.grab') }; };
const gMove = (y, x) => {
  if (!g) return false; const dy = y - g.y, dx = x - g.x;
  if (!g.on) {
    if (Math.hypot(dx, dy) < 7) return false;
    if (Math.abs(dx) > Math.abs(dy)) { g = null; return false; }
    if (VIEW.sheet.full && !g.grab && !(dy > 0 && g.pane?.scrollTop <= 0)) { g = null; return false; }
    g.on = true; g.y = y;
  }
  const now = performance.now(); g.vy = .6 * (y - g.ly) / Math.max(1, now - g.t) + .4 * g.vy; g.ly = y; g.t = now; VIEW.sheet.drag(y - g.y); return true;
};
let swallow = false;
const gEnd = () => { if (g?.on) { VIEW.sheet.drop(g.ly - g.y, performance.now() - g.t > 80 ? 0 : g.vy); swallow = true; setTimeout(() => { swallow = false; }, 60); } g = null; };
surface.addEventListener('touchstart', e => { const p = e.touches[0]; gStart(p.clientY, p.clientX, e.target); }, { passive: true });
surface.addEventListener('touchmove', e => { const p = e.touches[0]; if (gMove(p.clientY, p.clientX) && e.cancelable) e.preventDefault(); }, { passive: false });
surface.addEventListener('touchend', gEnd); surface.addEventListener('touchcancel', gEnd);
surface.addEventListener('mousedown', e => { if (e.target.closest('.grab')) gStart(e.clientY, e.clientX, e.target); });
addEventListener('mousemove', e => { if (e.buttons) gMove(e.clientY, e.clientX); }); addEventListener('mouseup', gEnd);
surface.addEventListener('click', e => { if (swallow) { e.stopPropagation(); e.preventDefault(); } }, true);

// ---------------------------------------------------------------- press, tap
// what a long press raises: the notes, unless the word is hidden and there is something to answer or reveal first
const raise = el => el.classList.contains('mask') ? ask(el) : S.review && el.matches('.hid,.end') ? revealMenu(el) : open(el);
let press = null, held = false, tap = null;
const drop = () => { clearTimeout(press?.timer); clearTimeout(press?.glow); press?.el?.classList.remove('pressing'); press = null; };
const wordAt = n => { const w = n?.closest?.('.w'); return w && !w.classList.contains('deco') ? w : null; };
mushaf.addEventListener('pointerdown', e => {
  if (e.button || e.target.closest('#surface')) return; drop(); held = false;
  const el = wordAt(e.target); press = { el, x: e.clientX, y: e.clientY, type: e.pointerType };
  if (!el) return;
  press.glow = setTimeout(() => el.classList.add('pressing'), 70);
  press.timer = setTimeout(() => { held = true; navigator.vibrate?.(8); $('#hint')?.remove(); raise(el); }, HOLD);
});
mushaf.addEventListener('pointermove', e => {
  if (!press) return;
  if (!held) { if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) drop(); return; }
  if (variant() === 'fold' || !S.sel) return; // finger still down: slide to a neighbouring word to correct the aim
  const w = wordAt(document.elementFromPoint(e.clientX, e.clientY)); if (w && w !== S.sel.el && !w.matches('.mask,.hid')) { S.sel.el = w; open(w); }
});
mushaf.addEventListener('pointercancel', () => { drop(); held = false; });
let spent = false; // releasing a long press must not click what has risen under the finger
addEventListener('pointerdown', () => { spent = false; }, true);
addEventListener('pointerup', () => { if (!press) return; spent = held; tap = held ? null : { el: press.el }; drop(); held = false; });
addEventListener('click', e => { if (spent) { spent = false; e.stopPropagation(); e.preventDefault(); } }, true);
// act on click, not pointerup: otherwise the same tap also lands on whatever just appeared under the finger
mushaf.addEventListener('click', e => {
  if (!tap || e.target.closest('#surface')) return; const { el } = tap; tap = null;
  if (!chooser.hidden) { hideChooser(); return; }
  if (S.sel) { close(); return; }
  if (el?.classList.contains('mask')) { ask(el); return; }
  if (S.review && el && strip.hidden) {
    if (el.classList.contains('end')) { const k = el.dataset.k; S.shown.has(k) ? hide(k) : (S.shown.add(k), recited(k)); tip.hidden = true; repaint(); drawBar(); aim(); return; }
    if (el.classList.contains('check')) { checkMenu(el); return; }
    if (el.classList.contains('hid')) { peek(el); return; }
  }
  clearArrive(); strip.hidden ? showStrip() : hideStrip();
});
mushaf.addEventListener('touchmove', e => { if (held && e.cancelable) e.preventDefault(); }, { passive: false });
mushaf.addEventListener('contextmenu', e => { e.preventDefault(); const el = wordAt(e.target); if (el && press?.type !== 'touch' && !held) { drop(); raise(el); } });
document.addEventListener('contextmenu', e => { if (!e.target.closest('#surface, #settings')) e.preventDefault(); });

// ---------------------------------------------------------------- jump to a look-alike and come back
function clearArrive() { $$('.w.arrive').forEach(e => e.classList.remove('arrive')); }
async function jump(go) {
  const [p, k, at, n] = go.split(','), s = S.sel, from = { p: +s.page.dataset.p, k: s.k, w: s.wi };
  if (!pageEl(+p) || pageEl(+p).classList.contains('blank')) { const b = $(`[data-go="${go}"] .ref span`, surface); b.textContent += S.en ? ' (page not in this prototype)' : ' (الصفحة خارج النموذج)'; return; }
  quiet(); close(); await wait(140); ignoreScroll = true; goPage(+p); const el = await fill(+p); ignoreScroll = false;
  await wait(60); clearArrive();
  for (let i = +at; i < +at + +n; i++) $(`.w[data-k="${k}"][data-w="${i}"]`, el)?.classList.add('arrive');
  if (S.review) { S.shown.add(k); repaint(); }
  S.trail = from; const [a, b] = from.k.split(':');
  back.innerHTML = `<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>${esc(ref({ s: +a, a: +b }))}`; back.hidden = false;
}
back.onclick = async () => {
  const f = S.trail; back.hidden = true; S.trail = null; clearArrive(); goPage(f.p); const el = await fill(f.p); await wait(80);
  open($(`.w[data-k="${f.k}"][data-w="${f.w}"]`, el), 'similar');
};

// ---------------------------------------------------------------- test: the page hides the words that are easy to swap
const plain = r => r.mid.map(x => x[0].replace(/[\u06d6-\u06dc]/g, '')).join(' ');
function testable(v) {
  const used = new Set(), out = [];
  for (const m of [...v.mt].sort((a, b) => b.score - a.score)) {
    if (!m.n || m.n > 4) continue; const span = spanOf(m); if (span.some(i => used.has(i))) continue;
    const opts = [m.here, ...m.there].filter(r => r.mid.length).filter((r, i, l) => l.findIndex(q => plain(q) === plain(r)) === i);
    if (opts.length < 2) continue; span.forEach(i => used.add(i)); out.push({ m, span, opts });
  }
  return out;
}
function paintTest(el, d) {
  $$('.w', el).forEach(w => { w.classList.remove('mask', 'cont', 'slip', 'kept'); w.classList.toggle('hid', S.review && !w.matches('.end,.deco') && !S.shown.has(w.dataset.k) && !S.said.has(`${w.dataset.k}/${w.dataset.w}`)); w.classList.toggle('check', S.review && S.check.has(`${w.dataset.k}/${w.dataset.w}`));
    const x = S.marks && w.dataset.w >= 0 && weak[`${w.dataset.k}/${w.dataset.w}`]; if (x) w.dataset.weak = x[0]; else delete w.dataset.weak; });
  if (!S.test) return;
  for (const [k, v] of Object.entries(d.v)) for (const q of testable(v)) {
    const res = S.results.get(`${k}/${q.m.i}`);
    q.span.forEach((i, n) => $(`.w[data-k="${k}"][data-w="${i}"]`, el)?.classList.add(res ?? 'mask', ...(n ? ['cont'] : [])));
  }
}
const repaint = () => Promise.all($$('.page[data-full]').map(async e => paintTest(e, await pageData(+e.dataset.p))));
function placeChooser(el) {
  const r = el.getBoundingClientRect(), l = el.closest('.l').getBoundingClientRect(), W = chooser.offsetWidth, H = chooser.offsetHeight + 60, up = innerHeight - l.bottom < H + 12;
  chooser.style.setProperty('--x', `${Math.max(10, Math.min(innerWidth - W - 10, r.left + r.width / 2 - W / 2))}px`); chooser.style.setProperty('--oy', up ? '100%' : '0%');
  chooser.style.top = up ? '' : `${l.bottom + 4}px`; chooser.style.bottom = up ? `${innerHeight - l.top + 4}px` : '';
}

// ---------------------------------------------------------------- words the reader misses
// A peek or a wrong answer strengthens the mark; getting the word right without help weakens it, at most once a session.
const attempt = new Set(), touched = new Set(); let since = 0;
const newSession = () => { attempt.clear(); touched.clear(); since = performance.now(); };
function missed(k, ws) {
  const first = !Object.keys(weak).length; let any = false;
  for (const w of ws) { const id = `${k}/${w}`; if (attempt.has(id)) continue; attempt.add(id); touched.add(id); any = true;
    const [lv, n] = weak[id] ?? [0, 0]; weak[id] = [Math.min(3, lv + 1), n + 1, new Date().toLocaleDateString('en-CA')]; }
  if (any) { keepWeak(); repaint(); if (first && S.marks) showTip(t('weakTip'), 3500); }
}
function gotRight(k, ws) {
  let any = false;
  for (const w of ws) { const id = `${k}/${w}`; if (!weak[id] || touched.has(id)) continue; touched.add(id); any = true; if (--weak[id][0] < 1) delete weak[id]; }
  if (any) { keepWeak(); repaint(); }
}
const wordsOf = k => $$(`.w[data-k="${k}"]:not(.end)`).map(w => +w.dataset.w);
function recited(k) { // an ayah revealed after long enough to have been said, not one tapped straight through
  const ws = wordsOf(k); if (performance.now() - since > ws.length * 250) gotRight(k, ws); since = performance.now();
}

async function ask(el) {
  close(); hideStrip(); clearArrive(); const s = await select(el), q = testable(s.v).find(q => q.span.includes(s.wi)); if (!q) return;
  $$('.w.pressing').forEach(e => e.classList.remove('pressing'));
  const els = q.span.map(i => $(`.w[data-k="${s.k}"][data-w="${i}"]`, s.page)).filter(Boolean); els.forEach(e => e.classList.add('on'));
  const opts = q.opts.map(r => ({ r, k: Math.random() })).sort((a, b) => a.k - b.k).map(x => x.r);
  chooser.innerHTML = opts.map((r, i) => `<button class="opt" lang="ar" data-i="${i}">${esc(plain(r))}</button>`).join(''); chooser.hidden = false;
  placeChooser(el);
  chooser.onclick = async e => {
    const b = e.target.closest('.opt'); if (!b) return;
    if (b.classList.contains('why')) { hideChooser(); open(el, 'similar'); return; }
    if (chooser.dataset.done) return; chooser.dataset.done = 1;
    const pick = opts[+b.dataset.i], ok = pick === q.m.here;
    S.results.set(`${s.k}/${q.m.i}`, ok ? 'kept' : 'slip'); (ok ? gotRight : missed)(s.k, q.span); els.forEach(e => { e.classList.remove('mask'); e.classList.add(ok ? 'kept' : 'slip'); });
    $$('.opt', chooser).forEach((o, i) => { if (opts[i] === q.m.here) o.classList.add('yes'); else o.innerHTML += `<small>${esc(ref(opts[i]))}</small>`; }); if (!ok) b.classList.add('no');
    if (ok) { await wait(650); hideChooser(); } else chooser.insertAdjacentHTML('beforeend', `<button class="opt why">${t('rule')}</button>`);
  };
}
function hideChooser() { if (chooser.hidden) return; chooser.hidden = true; delete chooser.dataset.done; $$('.w.on').forEach(e => e.classList.remove('on')); }

// ---------------------------------------------------------------- muraja'ah: recite from a hidden page (after muhaffidh.app)
const before = (a, b) => { const [s, x] = a.split(':').map(Number), [q, y] = b.split(':').map(Number); return s - q || x - y; };
const ayat = () => { const p = S.page, ps = wide() ? [p - 1 + p % 2, p + p % 2] : [p]; return [...new Set(ps.flatMap(p => $$(`.page[data-p="${p}"] .w[data-k]`).map(w => w.dataset.k)))]; }; // in reading order
let tipTime, tipped = false;
const showTip = (text, ms) => { tip.textContent = text; tip.hidden = false; clearTimeout(tipTime); tipTime = setTimeout(() => { tip.hidden = true; }, ms); };
const hide = k => { S.shown.delete(k); for (const m of [S.said, S.check]) for (const id of m.keys()) if (id.startsWith(`${k}/`)) m.delete(id); for (const id of attempt) if (id.startsWith(`${k}/`)) attempt.delete(id); since = performance.now(); }; // hidden again: a new attempt
function setReview(on) {
  close(); quiet(); S.review = on; S.shown.clear(); S.said.clear(); S.check.clear(); rest(); if (on) { useLab(); S.test = false; newSession(); $('#hint')?.remove(); }
  repaint(); near(S.page); hideStrip(); tip.hidden = true;
  if (on && !tipped) { tipped = true; showTip(t('tip'), 6000); }
}
function peek(el) { // shows for two seconds, then hides itself again
  tip.hidden = true; missed(el.dataset.k, [+el.dataset.w]); el.classList.add('peek'); clearTimeout(el.peek); el.peek = setTimeout(() => el.classList.remove('peek'), 2000);
}
function step(d) {
  if (S.sel) close(); hideChooser(); tip.hidden = true; const ks = ayat(); setTimeout(aim);
  if (d > 0) { const k = ks.find(k => !S.shown.has(k)); if (!k) { turn(1); since = performance.now(); drawBar(); return; } S.shown.add(k); recited(k); } // the page is done: go on to the next
  else { const k = ks.findLast(k => S.shown.has(k)); if (!k) return; hide(k); }
  repaint(); drawBar();
}
function revealMenu(el) {
  close(); hideStrip(); tip.hidden = true; const k = el.dataset.k; $$('.w.pressing').forEach(e => e.classList.remove('pressing')); el.classList.add('on');
  chooser.innerHTML = ['upTo', 'from'].map(a => `<button class="opt do" data-r="${a}">${t(a)}</button>`).join(''); chooser.hidden = false; placeChooser(el);
  chooser.onclick = e => {
    const a = e.target.closest('.opt')?.dataset.r; if (!a) return;
    if (a === 'upTo') ayat().filter(x => before(x, k) <= 0).forEach(x => S.shown.add(x)); else [...S.shown].filter(x => before(x, k) >= 0).forEach(hide);
    since = performance.now();
    hideChooser(); repaint(); drawBar(); aim();
  };
}
function drawBar() {
  bar.hidden = !S.review || !strip.hidden; if (bar.hidden) return;
  if (bar.lang !== by('ar', 'en')) { bar.lang = by('ar', 'en'); bar.innerHTML = `<span><button data-s="1" aria-label="${t('plus')}"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button><button data-s="-1" aria-label="${t('minus')}"><svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button></span><span><button data-ear><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg></button><button data-s="0">${t('done')}</button></span>`; }
  const m = $('[data-ear]', bar); m.dataset.ear = ear.on; m.setAttribute('aria-pressed', ear.on === 'on'); m.setAttribute('aria-label', t(ear.on ? 'listening' : 'listen'));
  $('[data-s="-1"]', bar).disabled = !ayat().some(k => S.shown.has(k));
}
bar.onclick = e => { if (e.target.closest('[data-ear]')) { ear.on ? quiet() : listen(); return; } const d = e.target.closest('button')?.dataset.s; if (d) +d ? step(+d) : setReview(false); };

// ---------------------------------------------------------------- listening: words appear as they are recited, nothing leaves the device (with the vowel check on, only what a reader agrees to share)
// ear.on: '' | 'wait' (permission, model) | 'on'. script: the words the follower expects, in order, over the pages in ear.pages
const ear = { on: '', script: [], pages: [], turn: 0, end: null };
const idOf = x => `${x.k}/${x.w}`;
async function lines(ps) { // the text of some pages, as the follower wants it
  const items = [], words = [], swaps = [];
  for (const p of ps) { if (!pageEl(p) || pageEl(p).classList.contains('blank')) break; const d = await pageData(p);
    for (const k of Object.keys(d.v).sort(before)) { swaps.push(...swapsOf(d.v[k], words.length)); d.v[k].w.forEach((w, i) => { items.push({ k, w: i, p }); words.push({ t: w.t, a: !i, k }); }); } }
  return { items, words, swaps };
}
const open1 = () => wide() ? [S.page - 1 + S.page % 2, S.page + S.page % 2] : [S.page];
const nextWord = () => { const i = ear.script.findIndex(x => !S.shown.has(x.k) && !S.said.has(idOf(x))); return i < 0 ? ear.script.length : i; };
async function aim(anew) { // point the follower at the first word still hidden, after a reveal, a hide or a page turn
  if (ear.on !== 'on') return;
  if (anew) { const v = open1(), ps = [...v, v.at(-1) + 1], x = await lines(ps); ear.pages = v; ear.last = ps.at(-1); ear.script = x.items; ear.worker.postMessage({ type: 'text', words: x.words, swaps: x.swaps, pos: nextWord(), turn: ++ear.turn }); }
  else ear.worker.postMessage({ type: 'seek', pos: nextWord(), turn: ++ear.turn });
}
async function listen() {
  if (ear.on) return; const go = ear.go = {}; ear.on = 'wait'; drawBar(); tip.hidden = true; hideChooser();
  const off = why => { if (ear.go === go) { quiet(); showTip(t(why), 4000); } };
  const ctx = new AudioContext(); ctx.resume(); // inside the tap, or Safari keeps it asleep
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); } catch (e) { console.warn('listen: microphone', e); ctx.close(); off('noMic'); return; }
  const drop = () => stream.getTracks().forEach(x => x.stop()); if (ear.go !== go) { drop(); ctx.close(); return; }
  try {
    ear.end = () => { drop(); ctx.close(); }; stream.getAudioTracks()[0].onended = () => off('noMic');
    ear.worker ??= new Worker(new URL('listen/worker.js', import.meta.url), { type: 'module' }); const w = ear.worker;
    let lv = 0, early = []; // what is said while the model loads is kept, then followed
    const mic = async () => {
      await ctx.audioWorklet.addModule(new URL('listen/mic.js', import.meta.url).href); if (ear.go !== go) return; const node = ear.node = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 0 });
      node.port.onmessage = ({ data: x }) => { if (ear.go !== go) return; let e = 0; for (const v of x) e += v * v; lv = Math.max(lv * .7, Math.min(1, Math.sqrt(e / x.length) * 9)); $('[data-ear]', bar)?.style.setProperty('--lv', lv.toFixed(2)); if (early) early.push(x); else w.postMessage({ type: 'audio', x }, [x.buffer]); };
      ctx.createMediaStreamSource(stream).connect(node);
    };
    await Promise.all([mic(), new Promise((ok, no) => {
      w.onerror = () => no(Error('worker')); w.onmessage = ({ data: m }) => {
        if (m.type === 'load' && ear.on === 'wait' && !ear.warm) { showTip(t('getting')(Math.round(m.part * 100)), 20000); }
        if (m.type === 'ready') { ear.warm = true; ok(); } if (m.type === 'error') { no(Error(m.message)); off('noEar'); }
        if (m.type === 'heard' && ear.on === 'on' && m.turn === ear.turn) heard(m.ev);
        if (m.type === 'take') listenTo(m).then(xs => vowels(m.k, xs)); };
      w.postMessage({ type: 'start', rate: ctx.sampleRate }); })]);
    if (ear.go !== go) return;
    ear.on = 'on'; await aim(true); takes(); if (ear.go !== go) return; since = performance.now(); for (const x of early.slice(-120)) w.postMessage({ type: 'audio', x }); early = null; drawBar(); showTip(t(S.vowels && lab.state === 'ready' ? 'listenTipV' : 'listenTip'), 4500);
    navigator.wakeLock?.request('screen').then(l => { if (ear.go === go) ear.lock = l; else l.release(); }).catch(() => {});
  } catch (e) { console.warn('listen:', e); drop(); if (ear.go === go) { ear.worker?.terminate(); ear.worker = null; ear.warm = false; } off('noEar'); }
}
function quiet() { if (!ear.on) return; ear.worker?.postMessage({ type: 'stop' }); ear.on = ''; ear.go = null; ear.turn++; ear.end?.(); ear.end = null; ear.lock?.release().catch(() => {}); ear.lock = null; tip.hidden = true; drawBar(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) quiet(); }); // never listen from the background
function heard(evs) {
  const flag = (i, n, alt) => { const xs = ear.script.slice(i, i + n), prev = xs.map(x => [idOf(x), weak[idOf(x)]?.slice(), attempt.has(idOf(x))]); if (xs.every(x => S.shown.has(x.k) || S.said.has(idOf(x)))) return; // already out: a repeat proves nothing
    for (const x of xs) { S.said.add(idOf(x)); S.check.set(idOf(x), { alt, prev }); } missed(xs[0].k, xs.map(x => x.w)); navigator.vibrate?.(12); };
  tip.hidden = true;
  for (const e of evs) {
    if (e.type === 'skip') flag(e.i, 1); if (e.type === 'swap') flag(e.i, e.n, e.alt);
    if (e.type === 'word') { const x = ear.script[e.i], id = idOf(x); if (S.check.has(id)) S.check.delete(id); // went back and said it right: the line goes, the shading stays
      else if (!S.said.has(id) && !S.shown.has(x.k)) gotRight(x.k, [x.w]); S.said.add(id); }
  }
  for (const k of new Set(ear.script.map(x => x.k))) if (!S.shown.has(k) && ear.script.every(x => x.k !== k || S.said.has(idOf(x)))) S.shown.add(k);
  repaint(); drawBar();
  const now = ayat(), last = evs.findLast(e => e.type === 'word'), ahead = last && ear.script[last.i].p > ear.pages.at(-1); // a gap may be left behind: go where the reader is
  if (ahead || now.length && now.every(k => S.shown.has(k)) && ear.script.some(x => x.p > ear.pages.at(-1))) onward(ahead);
}
// the vowel check (Quran Lab's model): off until switched on in the settings, and only where this copy has a key
let labKey; const getKey = () => labKey ??= import('./listen/quranlab-key.js').then(m => m.default, () => '');
const vowelNote = () => lab.state === 'loading' ? t('vowelsGet')(Math.round(lab.part * 100)) : lab.state === 'slow' ? t('vowelsSlow') : lab.state === 'failed' ? t('vowelsFail') : t('vowelsHint');
lab.onState = s => { const x = $('#vowels-note'); if (x) x.textContent = vowelNote(); takes(); };
const takes = () => ear.worker?.postMessage({ type: 'takes', on: S.vowels && lab.state === 'ready' });
async function useLab() { const key = await getKey(); if (S.vowels && key) startLab(key); }
function vowels(k, xs) { // one ayah's answer, a moment after it was recited
  if (!S.review || !S.shown.has(k)) return; const fresh = xs.filter(x => !S.check.has(`${k}/${x.word}`)); if (!fresh.length) return;
  const prev = new Map(fresh.map(x => [x.word, [`${k}/${x.word}`, weak[`${k}/${x.word}`]?.slice(), attempt.has(`${k}/${x.word}`)]]));
  for (const x of fresh) S.check.set(`${k}/${x.word}`, { vowel: x, prev: [prev.get(x.word)] }); missed(k, fresh.map(x => x.word)); repaint(); navigator.vibrate?.(12);
  if (!ayat().includes(k)) { const [s, a] = k.split(':').map(Number); showTip(t('vowelAt')(ref({ s, a })), 4000); }
}
async function onward(now) { // the page is recited: turn it, and keep the follower running across the turn
  const v = open1(), go = ear.go, nxt = v.at(-1) + 1; if (ear.turning) return; ear.turning = true;
  const add = wide() ? [nxt + 1, nxt + 2] : [nxt + 1], x = await lines(add.filter(p => p > ear.last)); await wait(now ? 0 : 700); ear.turning = false;
  if (ear.go !== go || S.page !== v[0] && S.page !== v.at(-1)) return;
  ear.pages = wide() ? [nxt, nxt + 1] : [nxt]; ear.script.push(...x.items); ear.last = add.at(-1); ear.worker.postMessage({ type: 'more', words: x.words, swaps: x.swaps }); turn(1);
}
async function checkMenu(el) { // a possible slip is a question, not a verdict
  close(); hideStrip(); tip.hidden = true; const id = `${el.dataset.k}/${el.dataset.w}`, c = S.check.get(id); el.classList.add('on');
  chooser.innerHTML = `<p class="ask">${c.vowel ? `${t('heardAs')} <b lang="ar">${esc(c.vowel.heard)}</b>${t('here')} <b lang="ar">${esc(c.vowel.was)}</b>` : c.alt ? `${t('heardAs')} <b lang="ar">${esc(c.alt.replace(/[\u06d6-\u06dc]/g, ''))}</b>` : t('unheard')}</p><button class="opt do" data-r="fine">${t('fine')}</button>${c.alt ? `<button class="opt do" data-r="rule">${t('rule')}</button>` : ''}`;
  chooser.hidden = false; placeChooser(el);
  chooser.onclick = e => {
    const a = e.target.closest('.opt')?.dataset.r; if (!a) return; hideChooser(); if (a === 'rule') { open(el, 'similar'); return; }
    for (const [x, was, tried] of c.prev) { S.check.delete(x); if (!tried) { if (was) weak[x] = was; else delete weak[x]; attempt.delete(x); } } keepWeak(); repaint(); // as if it was never marked
  };
}

// ---------------------------------------------------------------- quiet strip
const night = matchMedia('(prefers-color-scheme:dark)'), gear = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.85 1.85M16.65 16.65l1.85 1.85M18.5 5.5l-1.85 1.85M7.35 16.65L5.5 18.5"/><circle cx="12" cy="12" r="6.6"/></svg>';
const root = document.documentElement; // data-theme belongs to whoever hosts the page, data-mine is the reader's own choice
const dark = () => (S.theme || root.dataset.theme || (night.matches ? 'dark' : 'light')) === 'dark';
function showStrip() {
  back.style.visibility = 'hidden';
  strip.innerHTML = `<button data-a="review" aria-pressed="${S.review}">${t('review')}</button><button data-a="test" aria-pressed="${S.test}">${t('test')}</button><button data-a="settings" aria-label="${t('settings')}">${gear}</button>`;
  strip.hidden = false; mushaf.classList.add('stripped'); drawBar();
}
function hideStrip() { strip.hidden = true; mushaf.classList.remove('stripped'); back.style.visibility = ''; drawBar(); }
strip.onclick = e => {
  const a = e.target.closest('button')?.dataset.a; if (!a) return;
  if (a === 'test') { S.test = !S.test; if (S.review) setReview(false); if (S.test) { S.results.clear(); newSession(); } repaint(); near(S.page); }
  if (a === 'review') setReview(!S.review);
  hideStrip();
  if (a === 'settings') openSettings();
};

// ---------------------------------------------------------------- settings
function look() { // night and tajwid both change which page font is drawn
  root.dataset.mine = S.theme; close(); near(S.page);
}
night.addEventListener('change', () => { if (!S.theme) look(); });
new MutationObserver(() => { if (!S.theme) look(); }).observe(root, { attributeFilter: ['data-theme'] });

const by = (ar, en) => S.en ? en : ar;
const link = (href, ar, en) => `<a href="${href}" target="_blank" rel="noopener">${esc(by(ar, en))}</a>`;
let labKeyed = false; const SOURCES = () => [ // taken from lenses' manifest.json / NOTICES and the name tables of the font files
  [by('صفحات المصحف', 'Muṣḥaf pages'), `${by('خط مصحف المدينة، طبعة ١٤٢١هـ، مجمع الملك فهد لطباعة المصحف الشريف. توزيع الصفحات عن', 'Madīnah muṣḥaf typeface, 1421 AH edition, King Fahd Glorious Quran Printing Complex. Page layout from')} ${link('https://quran.com', 'Quran.com', 'Quran.com')}`],
  [by('ألوان التجويد', 'Tajwīd colours'), `${by('خط المجمع (الإصدار الرابع). طوّر ألوانه', 'The Complex’s V4 typeface. Its colours were developed by')} ${link('https://zoopernet.com', 'أيمن صديقي', 'Ayman Siddiqui')} ${by('مع رانيا وآمنة ونويد أحمد ومحمد زاهد وطوبى وأنزا، صدقةً جارية، على منهج مصحف التجويد لدار المعرفة وم. طه صبحي. الخط عن Quran.com، ودرجات الألوان هنا من اختيارنا.', 'with Rania, Amena, Naveed Ahmed, Mohammed Zahid, Tooba and Anza, as ṣadaqah jāriyah, after the Tajwīd Muṣḥaf of Dār al-Maʿrifah and Dr. Eng. Taha Subhi. Font via Quran.com; the shades here are ours.')}`],
  [by('معاني الكلمات', 'Word meanings'), `${link('https://tafsir.net/', 'مركز تفسير للدراسات القرآنية', 'Tafsir Center for Quranic Studies')} (CC BY 4.0)`],
  [by('الترجمة الإنجليزية للكلمات، والجذور', 'English glosses and roots'), `${link('https://corpus.quran.com', 'Quranic Arabic Corpus', 'Quranic Arabic Corpus')}${by('، كايس دوكس. الترجمة من جمع شهناز شيخ وكوثر خطري (GPL)', ', Kais Dukes. Glosses compiled by Shehnaz Shaikh and Kausar Khatri (GPL)')}`],
  [by('المفردات في غريب القرآن', 'al-Mufradāt fī Gharīb al-Qurʾān'), `${by('الراغب الأصفهاني، ت. صفوان الداوودي. النص عن', 'al-Rāghib al-Iṣfahānī, ed. Ṣafwān al-Dāwūdī. Text from')} ${link('https://github.com/OpenITI/0525AH', 'OpenITI', 'OpenITI')} ${by('(CC BY-NC-SA 4.0)، وتُختصر المواد الطويلة', '(CC BY-NC-SA 4.0); long entries are shortened')}`],
  [by('التفسير', 'Tafsir'), `${by('المختصر في تفسير القرآن الكريم، مركز تفسير، عن', 'al-Mukhtaṣar fī Tafsīr al-Qurʾān al-Karīm, Tafsir Center, via')} ${link('https://quranenc.com', 'QuranEnc.com', 'QuranEnc.com')}`],
  [by('الإعراب', 'Iʿrāb'), `${link('https://tafsir.net/', 'مركز تفسير للدراسات القرآنية', 'Tafsir Center for Quranic Studies')} (CC BY 4.0)`],
  [by('المتشابهات', 'Look-alikes'), `${by('الآيات المتشابهة عن', 'Pairs from')} ${link('https://quranpedia.net/', 'الموسوعة القرآنية Quranpedia', 'Quranpedia')} ${by('و', 'and')}${S.en ? ' ' : ''}${link('https://github.com/Waqar144/Quran_Mutashabihat_Data', 'Waqar144', 'Waqar144')} ${by('(CC0)، والضوابط والتوجيه عن Quranpedia. أما تحديد موضع الاختلاف كلمةً كلمةً فمن عمل هذا التطبيق.', '(CC0); rules and explanations from Quranpedia. The word-by-word comparison is worked out by this app.')}`],
  [by('الاستماع إلى التلاوة', 'Listening to recitation'), `${link('https://huggingface.co/Abdou/quran-asr-tiny', 'quran-asr-tiny', 'quran-asr-tiny')} ${by('(رخصة MIT) على', '(MIT), run on your device by')} ${link('https://onnxruntime.ai', 'ONNX Runtime Web', 'ONNX Runtime Web')} ${by('(رخصة MIT)، ويعمل كلّه في جهازك. يسمع الحروف دون الحركات، فلا يكشف خطأ التشكيل ولا التجويد.', '(MIT). It hears letters, not vowels, so it can’t catch vowel or tajwīd mistakes.')}`],
  ...labKeyed ? [[by('تدقيق الحركات', 'Vowel check'), `${link('https://sdk.quranlab.ai', 'TajweedFormer', 'TajweedFormer')} ${by('من Quran Lab، وهو وقف (رخصة NPL-1.3، مجاني دائمًا). يعمل النموذج في جهازك.', 'by Quran Lab, a waqf (NPL-1.3, always free). The model runs on your device.')}`]] : [],
  [by('خطوط النصوص', 'Text typefaces'), by('خط حفص العثماني لمجمع الملك فهد، و Noto Naskh Arabic و Literata (رخصة OFL)', 'KFGQPC Uthmanic Hafs; Noto Naskh Arabic and Literata (OFL)')],
];
const mini = { // the page, and where the notes land on it
  sheet: '<path d="M9 9h22M9 15h22M9 21h22"/><path class="n" d="M3 30a4 4 0 0 1 4-4h26a4 4 0 0 1 4 4v19H3z"/>',
  card: '<path d="M9 9h22M9 15h22M9 39h22M9 45h22"/><rect class="n" x="13" y="19" width="20" height="15" rx="3"/>',
  fold: '<path d="M9 9h22M9 15h22M9 39h22M9 45h22"/><path class="n" d="M3 20h34v14H3z"/>',
};
function drawSettings() {
  settings.lang = by('ar', 'en'); settings.dir = by('rtl', 'ltr');
  const pick = (name, val, on, html) => `<label><input type="radio" name="${name}" value="${val}" ${on ? 'checked' : ''}>${html}</label>`;
  settings.innerHTML = `<form method="dialog"><header><h1 id="settings-title" tabindex="-1" autofocus>${t('settings')}</h1><button aria-label="${t('close')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>
    <div class="row" role="radiogroup" aria-labelledby="lang-label"><span id="lang-label">${t('lang')}</span><div class="seg">${pick('lang', 'ar', !S.en, '<span lang="ar">العربية</span>')}${pick('lang', 'en', S.en, '<span lang="en">English</span>')}</div></div>
    <div class="row" role="radiogroup" aria-labelledby="theme-label"><span id="theme-label">${t('theme')}</span><div class="seg">${[['', 'auto'], ['light', 'day'], ['dark', 'night']].map(([v, k]) => pick('theme', v, v === S.theme, `<span>${t(k)}</span>`)).join('')}</div></div>
    <fieldset aria-describedby="notes-hint"><legend>${t('notes')}</legend><p class="hint" id="notes-hint">${t('notesHint')}</p><div class="kinds">${VARIANTS.map((v, i) => pick('notes', i, i === S.v, `<svg viewBox="0 0 40 52"><rect x="1.5" y="1.5" width="37" height="49" rx="4"/>${mini[v]}</svg><span>${t(v)}</span>`)).join('')}</div></fieldset>
    <label class="row"><span>${t('tajwid')}${S.test || !canShade ? `<small class="hint">${S.test ? t('tajwidOff') : by('لا يستطيع هذا المتصفّح عرضها ليلًا', 'This browser can’t show them at night')}</small>` : ''}</span><input type="checkbox" role="switch" name="tajwid" ${S.tajwid ? 'checked' : ''}></label>
    <ul class="legend">${LEGEND.map(([, a, b, ar, en]) => `<li><i style="background:light-dark(${a},${b})"></i>${by(ar, en)}</li>`).join('')}<li class="box"><i></i>${by('حركة تتغيّر عند الوقف', 'Vowel changes if you stop here')}</li></ul>
    <label class="row"><span>${t('weakT')}<small class="hint">${t('weakHint')}</small></span><input type="checkbox" role="switch" name="marks" ${S.marks ? 'checked' : ''}></label>
    <p class="count"><span>${Object.keys(weak).length ? words(Object.keys(weak).length) : t('none')}</span>${Object.keys(weak).length ? `<button type="button" data-clear>${t('clear')}</button>` : ''}</p>
    ${labKeyed ? `<label class="row"><span>${t('vowels')}<small class="hint" id="vowels-note" role="status">${vowelNote()}</small></span><input type="checkbox" role="switch" name="vowels" ${S.vowels ? 'checked' : ''}></label>${lab.client?.sharing.isAvailable ? '<quranlab-sharing-settings></quranlab-sharing-settings>' : ''}` : ''}
    <section class="sources"><h2>${t('sources')}</h2><dl>${SOURCES().map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl></section>
    <footer class="about"><p>${by('إتقان عونٌ على المراجعة، ولا يغني عن التعلّم والمراجعة مع معلّم مُجاز.', 'Itqaan is here to help you review. It doesn’t replace learning and reviewing with a certified teacher.')}</p><p><a href="privacy/">${by('الخصوصية', 'Privacy')}</a></p></footer></form>`;
  const mine = $('quranlab-sharing-settings', settings); if (mine) mine.client = lab.client; // the reader's own switch over sharing recordings
}
async function openSettings() { close(); labKeyed = !!await getKey(); drawSettings(); settings.showModal(); settings.scrollTop = 0; }
settings.addEventListener('click', e => { // two taps: this cannot be undone
  const b = e.target.closest('[data-clear]'); if (!b) return;
  if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = t('sure'); return; }
  weak = {}; keepWeak(); repaint(); b.previousElementSibling.textContent = t('none'); b.remove();
});
settings.addEventListener('change', e => {
  const { name, value, checked } = e.target;
  if (name === 'lang') { S.en = value === 'en'; drawBar(); drawSettings(); $(`[name=lang][value=${value}]`, settings).focus(); }
  if (name === 'notes') setVariant(+value);
  if (name === 'theme') { S.theme = value; look(); }
  if (name === 'vowels') { S.vowels = checked; if (checked) useLab(); takes(); }
  if (name === 'marks') { S.marks = checked; repaint(); }
  if (name === 'tajwid') { S.tajwid = checked; look(); }
  save();
});
if (!('closedBy' in HTMLDialogElement.prototype)) settings.addEventListener('click', e => { // Safari: tap outside to close
  if (e.target !== settings) return; const r = settings.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) settings.close();
});

// ---------------------------------------------------------------- notes style, keys, boot
function setVariant(i) {
  const s = S.sel; close(); reset(''); surface.hidden = true; S.v = i; save();
  if (s) setTimeout(() => open(s.el), 60);
}
$('.turn.next').onclick = () => turn(1); $('.turn.prev').onclick = () => turn(-1);
addEventListener('keydown', e => {
  if (settings.open) return;
  if (S.review && !e.target.closest('button') && [' ', '+', '=', '-'].includes(e.key)) { e.preventDefault(); step(e.key === '-' ? -1 : 1); return; }
  if (e.key === 'Escape') { if (!chooser.hidden) hideChooser(); else if (S.sel) close(); else hideStrip(); }
  if (e.key === 'ArrowLeft') { e.preventDefault(); turn(1); } if (e.key === 'ArrowRight') { e.preventDefault(); turn(-1); }
  if ('123'.includes(e.key)) setVariant(+e.key - 1);
});
addEventListener('hashchange', () => { const i = VARIANTS.indexOf(location.hash.slice(1)); if (i >= 0 && i !== S.v) setVariant(i); });
let rs; addEventListener('resize', () => { close(); clearTimeout(rs); rs = setTimeout(() => goPage(S.page), 80); });

INDEX = await (await fetch('data/index.json')).json();
font('Naskh', 'naskh'); font('Literata', 'literata'); buildPager();
root.dataset.mine = S.theme;
if (VARIANTS.includes(location.hash.slice(1))) S.v = VARIANTS.indexOf(location.hash.slice(1));
goPage(9); await fill(9);
$('.foot', pageEl(9)).insertAdjacentHTML('beforeend', `<span id="hint" style="position:absolute;inset-inline-end:0">${t('hint')}</span>`);
