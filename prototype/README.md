# Itqaan prototype (throwaway)

**Question:** how should word, ayah and look-alike help rise from a bare mushaf page, and get out of the way again?

    python3 -m http.server 4173 -d prototype

Then open http://localhost:4173/. Tap a bare page for the strip: muraja'ah, look-alike test, and the settings gear.

**The notes** (الحاشية, *ḥāshiya*) are what a long press (or right-click) raises. Settings chooses where they appear: `sheet` (foot of the page),
`card` (beside the word) or `fold` (between the lines). `#sheet`, `#card`, `#fold` in the URL and keys 1 2 3 also switch. They open on whatever was
last read: word, ayah or look-alikes. Tap the page or press Esc to dismiss.

**Muraja'ah** hides every word on the page, after muhaffidh.app: tap a word to peek for 2 seconds, tap an ayah number to show or hide that ayah,
`+` / `−` (or space / `-`) reveal the next ayah or hide the last, `+` on a finished page turns it, and holding a hidden word or an ayah number offers
"reveal up to here" / "hide from here". Holding a revealed word still raises the notes. Not copied: auto reveal.

**Words you miss** are shaded automatically. A peek, or a wrong answer in the look-alike test, strengthens a word's mark (three levels, once per attempt).
Getting it right without help weakens it one level, at most once a session; an ayah counts as recited only if it stayed hidden for about 0.25 s per word, so tapping `+` quickly proves nothing.
Hidden words show only a coloured line. Stored in localStorage (`itqaan-weak-words`: `"2:58/5": [level, times missed, last day]`). Settings can hide or clear the marks; a word's note can remove one.

**Listening** (the mic in the muraja'ah bar): words appear as they are recited, about half a second to a second behind the voice, and the page turns itself. A likely slip (a skipped word,
or a known look-alike wording) gets a dotted line and a missed-word mark; tapping it says what was heard and offers "I said it right", which takes both back. Going back and saying it correctly clears the line but keeps the mark.
Audio stays on the device (see the vowel check for the one exception); listening stops when the page is hidden. Parts are in `listen/`: `engine.js` (features and follower, no DOM), `worker.js`, `mic.js`, the 19 MB model and ONNX Runtime Web.
The model hears letters, not vowels. Numbers: `../research/recitation/README.md`.

**Vowel check** (settings, off by default): Quran Lab's TajweedFormer, through its hosted SDK 4. Nothing from Quran Lab loads until it is switched on; then 55 MB once. `listen/takes.js` cuts out each ayah recited
in order from start to stop, `listen/quranlab.js` runs it through the model in the background, `listen/feedback.js` (Quran Lab's documented engine) compares it with the ayah, and a changed vowel gets the same dotted line.
Only changed vowels show: letters and lengths flagged the accents of ordinary readers. If two ayat in a row take longer to check than to recite, or more than two wait, it pauses itself and following goes on.
Not checked: an ayah joined to the next, repeated, begun midway, longer than about 95 s, or with a slip already marked. The SDK always sends anonymous usage counts, and on the live site asks readers whether to share recordings: say so in a privacy policy.
Keys: `.env.development.local` (localhost) and `.env.production.local` (https://itqaan.23p.dev), git-ignored. `node prototype/tools/quranlab-key.mjs development|production` writes `listen/quranlab-key.js`; a deploy must run it with `production` (or `QURANLAB_KEY` set). Without that file the switch is hidden.
Tests: `node --test tests/*.test.mjs` (Quran Lab's vectors). Read `../CLAUDE.md` before changing the check.

**Decided so far:** no look-alike underlines on the page (the test and the notes cover it); keep all three styles, as a setting; open on the last thing looked at; hiding words on the page is the quiz, no separate one;
sources are listed at the foot of settings;
night mode lives in settings; tajwid colours are hidden during a test.

Settings are kept in localStorage (`itqaan-prototype`). Pages: juz 1 plus the pages its look-alikes sit on.
Fonts for new pages: `python3 tools/fetch_fonts.py`. Rebuild with `python3 tools/fetch_layout.py`, then `uv run tools/build.py` (reads `~/mycode/lenses/public/data/quran`).

**Tajwid** uses the V4 colour fonts (`fonts/t*.woff2`), same glyph codes as the plain V2 fonts. The font files are never changed (`fonts/NOTICES.txt`): `app.js` sets its own light and night shades with
`@font-palette-values`. It first checks that the browser really recolours a font; Linux WebKit does not, and shows the plain page at night. V4 stretches some lines sideways, so each line is scaled back to its V2 width.
The font's own notice: not for sale, charitable use only, printing and publishing need the Complex's permission.

Known: Linux WebKit misplaces harakat in the panel text (not on the mushaf page). Check on a real iPhone before trusting it.
Look-alike differences are computed in `tools/analyse.py`; rules are quoted from the lenses dataset (Quranpedia) and filtered, not written here.
