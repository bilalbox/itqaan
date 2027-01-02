<img src="public/icons/icon.svg" width="96" alt="إتقان">

# Itqaan · إتقان

A quiet virtual muṣḥaf for strengthening what you have memorised of the Qurʾān, and for catching subtle mistakes.
Hold a word for its meaning, the ayah's tafsīr and iʿrāb, and the ayat it is easily confused with. In murājaʿah the page is hidden and appears as you recite (hold − to hide it all again, or + to reveal it), and when you pause, or stop at the end of an ayah, what may have been a slip is pointed out: a word left out, a look-alike wording, or another word altogether. Letters left out and vowels changed are pointed out only once you stop listening, as these are more often wrong; they do not mark a word as weak. Done lists all there is to look at, as the end of a sitting in Voice mode does. If you pass over an ayah, or several words in a row, you are taken back to it and followed from there. Until the ayah is over, a word left out or swapped is marked but stays hidden, so that you can go back and say it. A tap on a mark says what it is about. If you turn pings on in the settings, you also hear when a word was left out or swapped, and when you have put it right. A reciter can also say the missed words for you at the end of the ayah, with a few before them to lead in, and how an ayah you passed over begins. It does not check tajwīd.

Any ayah can be played on from, recited by Ibrahim al-Akhdar, Mahmoud Khalil al-Husary, Ali al-Hudhaify, Saud al-Shuraim or Saber Abdulhakam, with the word being said pointed out. A mark in murājaʿah can be heard as it is recited.

Voice mode puts the page away. Choose a stretch by juzʾ, ḥizb, page, or surah and ayah, then hear a reciter through it, recite it from memory, or be asked from it as in a competition: the reciter opens at a place you don't know beforehand, and you go on. What may have been a slip is listed at the end, and each opens on the page. If you choose so in the settings, a page on which you asked for a prompt is recited again from its top.

A review plan says what to recite each day, for those who have memorised much or all of the Qurʾān. Say what you know and how often you go through it, a juzʾ a day unless you choose otherwise, and home tells you what is due. When you finish, you say in one go which pages were shaky or weak: a weak page comes back after 1, 3 and 7 days, and the rest wait for their turn. A map shows every page, how lately you recited it and where it is weak. The plan stays on your device, and can be saved to a file. Why it works so: [ADR 2](docs/adr/0002-rotation-with-early-returns.md).

Itqaan helps you review. It does not replace learning and reviewing with a certified teacher, and its automatic checks can be wrong.

All 604 pages of the Madīnah muṣḥaf are here. It opens where you left it, and going back from a page leads home, to the search. The head of a page says which juzʾ, ḥizb and quarter you are in, and in murājaʿah how much of the ḥizb you have revealed; press it to go to another, or the name of the sura for the list of them. Search goes to a sura, a page, a juzʾ or ḥizb, an ayah (2:255) or the words of one, typed in today's spelling. The interface is in Arabic, English and Indonesian. Pages you have opened work offline, and the settings can download the rest.

## Run it

Needs Node 24 and pnpm.

    pnpm install
    pnpm dev        # http://localhost:4180
    pnpm check      # formatting, types and unit tests, including every page's data
    pnpm e2e        # browser tests; first: pnpm exec playwright install chromium firefox webkit

Listening needs a free key from [Quran Lab](https://sdk.quranlab.ai), as `VITE_QURANLAB_KEY` in `.env.development.local` and `.env.production.local`. Both files are git-ignored. Without a key, the microphone button is hidden and everything else works.

The tests that listen use the real model, and recordings that are not ours to publish. With those in `tests/audio/`, run them with `ITQAAN_LISTEN=1 pnpm e2e listen`. Otherwise they are skipped.

## Where things are

| | |
|---|---|
| `src/lib/` | the muṣḥaf itself: pages, gestures, review, missed words. `plan.ts` and `passes.ts` are the rules of the review plan, and `planning.svelte.ts` keeps it. `layout.ts` decides how a page is set. `voice.svelte.ts` is Voice mode, `sitting.ts` what it asks of the reader, and `microphone.ts` and `hearing.ts` what it shares with murājaʿah |
| `src/components/` | the notes, menus and settings, in Svelte |
| `src/listen/` | following a recitation and pointing out possible slips. How it was measured: [research/recitation](research/recitation/README.md) |
| `android/` | the Android app: the site, and listening and Listen while the phone is locked. `src/lib/pocket.ts` is its other half |
| `public/data/`, `public/fonts/` | what the pages are made of. `tools/` builds and fetches them |

The design prototype this grew from is on the [`prototype` branch](https://github.com/bilalbox/itqaan/tree/prototype).

To rebuild the data (it reads the Lenses project beside this one): `python3 tools/fetch_layout.py`, `python3 tools/fetch_fonts.py`, `python3 tools/fetch_qp_v2.py`, `uv run tools/build_data.py`, `uv run tools/build_timings.py`, then `pnpm test`.

## On Android, with the phone locked

A browser gives a page silence once the phone is locked, so listening stops there. The app in `android/` opens the same site in a web view, beside a service that keeps the microphone, and listening goes on until it is paused or stopped, in itqaan or in the notification, or until 5 minutes pass with nothing recited. Listen has such a service as well, without the microphone, or Android would stop it after the ayah being played. How that was tried: [research/pocket](research/pocket/README.md). Why itqaan is a web app first, and what may go in this one: [ADR 1](docs/adr/0001-web-first-with-optional-native-wrapper.md).

    android/build.sh          # android/dist/itqaan-debug.apk, with JDK 17 or later and the Android SDK alone (platform and build-tools 36)

To give it to others, build it with `android/build.sh release`: it asks for the password of `~/keys/itqaan-upload.jks`. Every update has to be signed with that key, or a phone refuses it. A debug build is for trying things only: it can be inspected, and another app can have it open any page.

Then `android/publish.sh` puts it on [GitHub](https://github.com/bilalbox/itqaan/releases/latest) and writes its build number in `.env`. Once that is deployed, the settings offer the app to browsers on Android, and an older app says so: its gear glows, and from 0.3 on it fetches and installs the new one itself when asked (`Update.java`). To try that with debug builds, start the older one with `--es apk` and the address of the newer. `android/publish.sh --check` only says whether it could be published.

It shows what is online: `src/lib/pocket.ts` has to be deployed for the app to use it. A debug build can be pointed at `pnpm dev`: `adb reverse tcp:4180 tcp:4180`, then `adb shell am start -n dev.twenty3p.itqaan.debug/dev.twenty3p.itqaan.Main --es url http://localhost:4180/`.

## Put it online

    pnpm run deploy

This checks that the production key is there, runs `pnpm check`, builds, and deploys with Cloudflare's `cf` as `cloudflare.config.ts` says. To host your own copy, change the name and address there.

## Licences

The code is [MIT](LICENSE). These parts are not ours to put under it:

| Part | Terms |
|---|---|
| `src/listen/feedback.ts`, `src/listen/judge.ts`, `src/listen/judge-worker.ts`, `tests/unit/feedback.test.ts`, `tests/fixtures/`, `.claude/skills/quranlab-sdk/` | Quran Lab's [NPL-1.3](LICENSES/NPL-1.3.txt): never for sale, no ads or payment on what it powers |
| TajweedFormer, the model that listens | NPL-1.3 and Quran Lab's [access terms](https://sdk.quranlab.ai/licences/access-terms-3.txt). Loaded from Quran Lab, not included |
| `public/data/` | Several sources, some non-commercial: [NOTICES.txt](public/data/NOTICES.txt) |
| The recitations of Ibrahim al-Akhdar, Mahmoud Khalil al-Husary, Ali al-Hudhaify, Saud al-Shuraim and Saber Abdulhakam | © the reciter and producer of each. Not included: whole surahs are from [MP3Quran](https://mp3quran.net), made smaller by `tools/build_surahs.py` and kept on our server, single ayat are played from [EveryAyah](https://everyayah.com) |
| The muṣḥaf fonts | King Fahd Glorious Quran Printing Complex: free to use, never sold or changed. The tajwīd colour fonts are for non-commercial use only. Terms and credits: [NOTICES.txt](public/fonts/NOTICES.txt) |
| `literata.woff2`, `naskh.woff2` | [OFL 1.1](LICENSES/OFL-1.1.txt) |

So the app as a whole must stay free. Privacy: [privacy](privacy/index.html).
