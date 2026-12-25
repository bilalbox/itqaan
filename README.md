<img src="prototype/icons/icon.svg" width="96" alt="إتقان">

# Itqaan · إتقان

A quiet virtual muṣḥaf for strengthening what you have memorised of the Qurʾān, and for catching subtle mistakes.
Hold a word for its meaning, the ayah's tafsīr and iʿrāb, and the ayat it is easily confused with. In murājaʿah the page is hidden and appears as you recite.

Itqaan helps you review. It does not replace learning and reviewing with a certified teacher, and its automatic checks can be wrong.

It is a prototype: juzʾ 1 and the pages its look-alikes sit on.

## Run it

    uv run prototype/tools/fetch_fonts.py    # once: the muṣḥaf fonts are not in this repository
    python3 -m http.server 4173 -d prototype

Then open http://localhost:4173/. How it works: [prototype/README.md](prototype/README.md). What was measured: [research/recitation](research/recitation/README.md).

The optional vowel check needs a free key from [Quran Lab](https://sdk.quranlab.ai). Without one, its switch is hidden and everything else works.

## Put it online

It is a static site; `prototype/` is the folder to publish. Before each deploy, with the production key in `QURANLAB_KEY` or `.env.production.local`:

    uv run prototype/tools/fetch_fonts.py
    node prototype/tools/quranlab-key.mjs production

## Licences

The code is [MIT](LICENSE). These parts are not ours to put under it:

| Part | Terms |
|---|---|
| `prototype/listen/feedback.js`, `feedback-worker.js`, `tests/`, `.claude/skills/quranlab-sdk/` | Quran Lab's [NPL-1.3](LICENSES/NPL-1.3.txt): never for sale, no ads or payment on what it powers |
| TajweedFormer, the vowel check's model | NPL-1.3 and Quran Lab's [access terms](https://sdk.quranlab.ai/licences/access-terms-3.txt). Loaded from Quran Lab, not included |
| `prototype/data/` | Several sources, some non-commercial: [NOTICES.txt](prototype/data/NOTICES.txt) |
| The muṣḥaf fonts | King Fahd Glorious Quran Printing Complex, all rights reserved. Not included |
| `literata.woff2`, `naskh.woff2`, letter shapes in the icon | [OFL 1.1](LICENSES/OFL-1.1.txt) |
| `prototype/listen/` model and ONNX Runtime | MIT, [LICENSES.txt](prototype/listen/LICENSES.txt) |

So the app as a whole must stay free. Privacy: [prototype/privacy](prototype/privacy/index.html).
