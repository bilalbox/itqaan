# Can a local model check recitation? (measured 2026-12-25)

## Now: one model, TajweedFormer 4.0.0
The app listens with Quran Lab's model alone. `src/listen/follower.ts` follows its live output. When the reader stops at the end of an ayah, or pauses inside one for 0.7 s, `src/listen/judge.ts` looks at the whole take: Quran Lab's documented engine at its strict set, plus two additions of our own that use the same likelihoods (a word left out, a look-alike wording said). Scripts: `v4/`, written for a scratch folder.

**Following.** 16 recordings of 2:58-2:62 (three reciters, and four spliced test files): every word followed, about 0.4 s after it ends plus the model's own delay. Ordinary readers (RetaSy, 61 clips labelled correct, 220 words): 96.8%.

**Wrong flags on recitation accepted as correct**

| Shown | Three reciters, 12 ayat, 270 words | Ordinary readers, 220 words |
|---|---|---|
| vowel changed | 1 word | 2.7% of words |
| letter left out | 0 | 1.8% |
| vowel left out | 0 | 0.9% |
| vowel added | 0 | 0.5% |
| word left out | 0 | 0.5% (1 word) |
| another word said (every word offered the nearest other word) | 0 | 0 |
| *letter changed (not shown)* | 2 | 6.8% |

Since 2027-01-02 only the changed vowel and the letter left out are shown of these sounds, and only once the reader has stopped; neither marks a word as weak. At the rates above a correct page would show several. An ending said aloud at a stop with another vowel than the word has counts as a changed vowel. Nothing was measured again for this: checks were only taken away.

The flags depend a little on where the model's chunks fall. With 90 and 210 ms of silence put first, six of the recordings still had none of the flags that are shown. In `slips.wav` the h of 2:60/9 and the th of 2:60/10, both said by the reciter, are flagged in some runs and not in others.

A busy device loses sound: with this laptop overloaded, 5 s of 40. A take that has lost more than 80 ms is followed but not judged, and the reader is told.

**Pauses inside an ayah** (2026-12-26, scripts in `pauses/`, the app's own listener with the real model, faster than real time). The engine's thresholds were fitted on whole ayat, so the same recordings were judged both ways. Look-alike wordings were not listened for.

| Correct recitation | Judged at each pause | Judged once, at the end |
|---|---|---|
| 2:61, 2:74, 5:3, three reciters, 471 words (looked at while building) | 3 flags | 5 flags |
| 2:187, 2:255, 24:35, four reciters, 652 words (not looked at before) | 2 flags | 3 flags |

Seven ways of pausing and going back, 10 clips each, cut out of three reciters' 2:187 and 2:255:

- a word left out, then a pause: pointed out in 20 of 20, whether the reader then went back or on;
- straight back to it with no pause: followed in 10 of 10, and never called left out;
- a pause, going back two words, or half a word and starting again: every word heard again, none called left out in 40;
- letters or vowels flagged in 7 of the 70 clips, all of one reciter's, some of it from the cutting.

**Pings the microphone picks up** (`pauses/ping.mjs`): the two slip sounds mixed into each pause, at 0.3 and 1 times the loudness of the voice. Over 295 words of 2:187 and 2:255 from three reciters, and 30 of the clips above, the flags were the same as with no ping, every word was followed, and all 20 words left out were still found.

**The word a sound is shown in** (2026-12-27, `src/listen/written.ts`). A changed vowel or a letter not heard is shown in its whole word. The spelling was laid beside the reference's units for every word of the mushaf in each of its forms, 521,315 letters: 95.5% could be placed, each on a letter that is said so. Most of the rest are the alif that begins a word and the n of a tanwin, which have no letter with a sign to show, and the letter names that open suras: those are still shown by themselves. One word, بِأَيۡيْدٖ, can be laid two ways, on one ya or the other.

**Noise that hides the pauses** (2026-12-27, al-Akhdar, the app's own listener with the real model, faster than real time). With steady noise about 10 dB under the voice no silence was found: 4 minutes of 2:1 onwards became one take, judged only at the end, in 8 s on this laptop; finding silences took 12.9 s of the page's main thread, and grew with the square of the take. Loudness is now reckoned once, and after 30 s a take also ends where an ayah is over and the model has heard nothing of the text for 0.3 s. A take is cut at 2 minutes at the latest (it was 10, for which the judge's tables alone would come to about 3 GB).

| | Takes | Words followed | Wrong flags |
|---|---|---|---|
| 4 min, no noise: before, after | 15, the same 15 | 140, 140 | 0, 0 |
| 4 min, noise: before, after | 1, 7 (the longest 47 s) | 140, 140 | 0, 0 |
| 200 s from 2:60 on, not looked at before, noise | 4 (the longest 89 s) | 138 | 0 |
| the same with 7 words planted in the text, and with louder noise | 4 and 4 | 137, 137 | 0 and 1 (a sound); 7 of 7 planted words found left out in both |

Not measured: other reciters in noise, and pauses inside an ayah in noise, which are not seen: what was missed is then told at the end of the ayah.

**An ayah that says the same words twice** (2026-12-27). A reader said 7:187 with عند الله, which is how it goes on the second time, where it has عند ربي the first, put it right, and was not followed again for several ayat. The follower could go back 14 words only: once it had gone on to the second place the right one was out of reach, and it caught at likenesses further and further on. It now reaches back to where the ayah opens, and to where a leap ahead was made from. And where two words lead on two ways within one ayah (274 ayat, 686 places) each way is listened for at the other, by the same comparison and margin as the look-alikes of other ayat.

| | Before | After |
|---|---|---|
| Made-up sound of that slip, with errors, stops and ways back at random: the rest of 7:187 lost | 98 of 300 | 0 of 144 |
| of those, the ayat after it lost too | 7 | 0 |

With the real model, al-Akhdar and al-Husary, after:

| | |
|---|---|
| Correct recitation: 43 recordings of ayat with such places, and 2:1-50 | 1,520 of 1,520 words followed, no flags |
| The other way's word put in, a stop, then right from two words back (34 clips) | 34 told of as another word; 587 of 590 words followed; 1 other flag |

Whoever goes on past the other way's word, for several words, is taken to have moved there: they are followed back, but not always told. Not measured: ordinary readers.

**A short stop at the end of an ayah.** In `slips.wav` the breath after 2:59 has a faint sound in it, and after a few seconds of digital silence it was taken for two silences too short to be a stop: 2:59 was then judged only with 2:60. One faint 20 ms sound no longer divides a silence. On the 652 words not looked at before, the flags stayed at 2.

Not measured: ordinary readers, a phone, and people really correcting themselves. In the word paused on, only a changed vowel is pointed out, as it may have been cut short.

**Planted, caught.** The expected text was changed under real audio, which is easier than a real mistake. Ordinary readers: word left out 146 of 181, letter left out 195 of 208, vowel changed 180 of 191, another word said 204 of 220. Reciters: another word said 268 of 270.

**Limits.** About 15 minutes of audio, mostly short suras. The margins for our two additions (6 and 3, in nats) were looked at on this same set, though the wrong flags hardly moved between 3 and 12. An ayah joined to the next is judged only once the reader stops, and its last word is not judged. **Not run on a phone**, and not measured on people making real mistakes on purpose.

**Cost.** The model takes about 12% of one core on this laptop (Core Ultra 9 285H), following under 0.5%, judging 0.1 to 0.4 s an ayah.

---
What follows is the earlier work, with a second, letters-only model that is no longer in the app.

This was measured on the prototype. The scripts and the paths below are as they were then: see the [`prototype` branch](https://github.com/bilalbox/itqaan/tree/prototype). The letters-only engine was removed from the app the same day.

**Short answer:** yes for skipped words and look-alike swaps; no for vowels or tajwid with any openly licensed small model found. Quran Lab's TajweedFormer (free, through its SDK only) does hear changed vowels: see the end.

## Models
| Model | Size | Licence | Writes | Notes |
|---|---|---|---|---|
| Quran-Lab `zipformer_p-arabic-v3` (phonemes, streaming) | 73 MB int8 | NPL: free, never for sale; download needs approval | phonemes, so vowels too | Not tested here. Authors report 1.4% phoneme error (studio), 3.7% (phone), 9.1% (unseen reciter) |
| Abdou `quran-asr-tiny` | 19 MB int8 | MIT | letters only | Tested below |
| Khatma / Tilawa FastConformer | 89 MB | CC BY 4.0 / MIT | card says no harakat check | Not tested |

## quran-asr-tiny: speed in the browser (onnxruntime-web 1.24.3, one thread, random input)
About 52 ms for 2 s of audio and 200 ms for 8 s on this laptop, near identical in Chromium, WebKit and Firefox. With Chromium slowed 4x: 210 ms and 830 ms.
Runtime download adds about 12 MB before compression. No real phone was tried.

## quran-asr-tiny: accuracy (native onnxruntime, same model file)
Score = how much better the audio fits "the mistake" than the true text; flag when it beats a margin.

| | margin 0 | margin 5 | margin 10 |
|---|---|---|---|
| Skipped word caught (204, cut out of studio audio) | 95.6% | 95.6% | 95.6% |
| Look-alike swap caught (184, spliced studio audio) | 95.1% | 91.8% | 85.3% |
| of which one letter apart (40) | 92.5% | 77.5% | 50.0% |
| False "skipped", ordinary readers (485 words, 119 clips labelled correct) | 5.8% | 1.9% | 1.2% |

Comparing the plain transcript with the ayah instead flags 9.3% of ordinary readers' words (535 words, 145 clips), against 0 to 0.25% for two studio reciters. So score specific mistakes; do not diff transcripts.

**Limits:** mistakes were made by splicing studio reciters, not by real people slipping. False alarms for look-alike swaps were not measured on ordinary readers.
The ordinary readers are RetaSy's clips (CC BY 4.0), mostly short surahs. Letters only: vowel mistakes are invisible to this model.

## The app's follower, streaming (what is actually built)
Costs were tuned on Hani ar-Rifai; al-Minshawi was held out.

| | tuning reciter | held-out reciter |
|---|---|---|
| Look-alike swap caught (92 each) | 92% | 88% |
| of which one letter apart (20 each) | 70% | 65% |
| Skipped word caught (102 each) | 89% | 83% |
| Flags elsewhere in those spliced passages | 0.8% of words | 1.2% of words |

- Ten correct full pages (2:58-61 and 2:89-93, five reciters): every word followed, no false flags. Al-Husary, Alafasy and as-Sudais were not used for tuning.
- Ordinary readers (145 clips labelled correct, 535 words): 95% of words followed, 1.9% flagged. Clips labelled incorrect: 6.0% flagged. No look-alike swaps were listened for here, so their false alarms are unmeasured.
- Words appear about 0.5 to 0.8 s after they end (one passage, this laptop).
- Known misses: short words (ma, min, bihi, lahu) skipped, and one-letter changes such as wa- added or -hum for -hu.
- Browser tests (`ear.mjs`, `ear2.mjs`) play a recitation with two planted slips: both caught, nothing else flagged, in Chromium, Firefox and WebKit. WebKit's own capture was simulated.

## Rerun
Scripts expect to run from one working folder with the model in `m/`, audio in `aud/` and `ama/`, and onnxruntime-web beside `t.html`. Order: `pairs.py`, `dec.py`, `score.py`, `splice.py`, `ama.py`, `ama2.py`; `time.mjs` for speed. For the follower: `mk.py`, `mist.mjs` + `sum.py`, `lab.py`, `amas.mjs` + `asum.py`, `long.mjs`; `e2e.py` then `ear.mjs`, `ear2.mjs`.
Audio came from everyayah.com (Hani ar-Rifai, al-Minshawi) and is not kept here.

## Vowels, with Quran Lab's TajweedFormer 4.0.0 (SDK 4.1.2 web, context c16_l64, strict set)
Engine: `prototype/listen/feedback.js`. Quran Lab's vectors: 29 of 29 cases offline, 77 of 77 live in Chromium (letters, vowels, lengths; the other checks are not built). Scripts in `vowels/`, written for a scratch folder.

Wrong flags on recitation accepted as correct, and planted vowel changes caught (the expected vowel changed under real audio, which is easier than a real mistake):

| Shown | 5 reciters, 27 ayat, 617 words | Ordinary readers, 115 clips, 402 words | Caught: reciters / ordinary |
|---|---|---|---|
| **vowel changed (what the app shows)** | 0% of words | 1.5% of words, 0.45% of places | 134 of 135 / 220 of 230 |
| all vowel checks | 0% | 2.2% | 135 of 135 / 226 of 230 |
| vowels and lengths | 0% | 4.5% | 135 of 135 / 226 of 230 |
| letters | 0.8% | 10.4% | not measured |

- The ordinary readers are mostly on al-Fatihah and short surahs, one of them read 63 of the 115 clips, and many letter flags are real accent (ح as ه, ص as س). The class to show was chosen on this same set, so 1.5% is a little hopeful.
- Quran Lab's own figures on real learners at strict are lower: about a third of vowel mistakes caught.
- 27 of 45 ayat gave a take: these recordings run almost straight on from one ayah to the next. Ayat without a clear stop are skipped.
- A real spoken change (Husary's ghayri from 1:7 put into 2:59) was flagged in the app, on that word only; the unchanged ayah was not.

**Speed.** On this laptop (Core Ultra 9 285H): the SDK about 15% of one core alone, 31 to 37% with four copies running. A 27 s ayah was answered about 10 s after it ended with two tests running. Galaxy A53, estimated from Geekbench 6 single-core scores (about 850 against 2,700, so 3.2 to 4 times slower), **not run on a phone**: the letters-only follower keeps one of its two fast cores busy with words 0.3 to 0.5 s later, and the SDK needs about half of the other.

## The recordings that are played

Three from EveryAyah were compared on 2026-12-26: sound on 169 ayat over all 114 suras, word timings against where TajweedFormer hears each word begin (`qaris/starts.mjs`), on a random sample and a few known ones.

| | Ibrahim al-Akhdar, 32 kbps | Mahmoud Khalil al-Husary, 64 kbps | Ayman Suwaid, 64 kbps |
|---|---|---|---|
| Files, and ayat timed | 6,236 of 6,236 | 6,236 of 6,236 | 6,236 of 6,236 |
| Size | about 460 MB | 1.2 GB | 1.2 GB |
| Loudness, 5th to 95th percentile | -20.7 to -14.2 LUFS | -22.6 to -14.3, loudest -9.5 | -19.6 to -10.3, loudest -5.3 |
| Ayat with over 0.1% of samples clipped | 0 | 1 | 13 |
| Word starts, off from a constant offset: median / 90% / 99% | 22 / 75 / 867 ms (743 words) | 70 / 210 / 760 ms (602 words) | not measured |
| Flags on this correct recitation | 0 | 0 | not measured |

- **Ayman Suwaid is left out**: clipped and uneven, with noise nearer the voice.
- **The odd ones were listened to apart**: al-Akhdar's 36 with long gaps, and 30 of al-Husary's that looked wrong. Long gaps are mostly the qari going back to say a phrase again after a breath: the word pointed out then waits.
- **Corrected**: 20 words, more than a second off, in `tools/build_timings.py`. Only ayat that were listened to are corrected, so a few more like them must remain.
- **Not corrected**: words beginning with a long nn or mm, and the letters that open a sura. The model hears those late. The last word of 36:12, noted before as 1.5 s off, is one of these.
- **While a marked word is played with the microphone on**, the listener is given silence. In the browser test, what the page plays is fed to its microphone: nothing is taken as recited, the mark stays, and the reader is followed again afterwards.

Not measured: phones, and a real loudspeaker in a room.

### Two more: al-Hudhaify and al-Shuraim

Measured on 2026-12-28 the same way, on the 64 kbps files that are played: the same 169 ayat for sound, and for word starts the same random sample with the known ones, 68 ayat of each.

| | Ali al-Hudhaify, 64 kbps | Saud al-Shuraim, 64 kbps |
|---|---|---|
| Files, and ayat timed | 6,236 of 6,236 | 6,236 (4:31 only from `www.everyayah.com`), 6,235 timed |
| Size | 855 MB | 530 MB |
| Loudness, 5th to 95th percentile | -16.1 to -12.4 LUFS, loudest -10.9 | -20.2 to -11.6, loudest -9.6 |
| Ayat with over 0.1% of samples clipped | 6, the worst 0.21% | 13, the worst 0.35% |
| Word starts, off from a constant offset: median / 90% / 99%, as built | 20 / 80 / 290 ms (1,160 words) | 30 / 110 / 360 ms (1,157 words) |
| Flags on this correct recitation | 3 (vowels) | 7 (5 vowels, and a word left out in 14:9 and in 24:35) |

- **Both are taken.** Their word starts are as near as those of the two already played.
- **al-Shuraim's sound is the weaker.** As many of his ayat are clipped as of Ayman Suwaid's, who was left out, but far less: at worst 0.35% of samples, where Suwaid has five ayat over 0.6% and two at 7% and 11%. His voice still rings where most files end, about 19 dB under it (al-Husary's is 47 under), so one ayah follows the last without a silence. This was measured, not listened to by a person.
- **He says some ayat twice in one file**, 3:36, 9:48, 14:50 and 44:50 among them, 13 found. The times are of the first; while he says it again the last word stays pointed out.
- **The 64 kbps files begin earlier than those that were timed** (128 kbps). In the 68 ayat, heard in both, words begin 49 ms earlier for al-Hudhaify (each ayah's mean 26 to 62, 5th to 95th percentile) and 26 ms for al-Shuraim (13 to 34). Laid over each other the sound says 52 and 26: two frames of an mp3, and one. The times are moved by that much, but for 6 ayat of al-Hudhaify and 21 of al-Shuraim that are the same bytes in both folders.
- **Times that did not belong to the file.** In every ayah the end of the last word was held against the length of the file, and the 77 more than 1.5 s short of it or 0.15 s past it were listened to. Besides pauses and ayat said twice, seven of al-Shuraim's were wrong: 12:76 has no times, 78:40 and 91:14 have few, and 12:50, 12:75, 40:64 and 91:15 have those of another recording. They are now timed by where the model hears each word.
- **Corrected besides**: 4 words of al-Hudhaify's and 6 of al-Shuraim's, more than a second off or not timed at all, among the ayat listened to. More like them must remain.
- **Not every word that seems off is.** In 8:16, 20:87, 35:9 and 66:5 al-Hudhaify says words again after a breath. The dataset has the second time and the model reported only the first; given only what follows the breath, it heard them where the dataset has them. Those are left as they were.

**Listened to** here means by the model, on the file that is played. No person has yet heard these two for this check.

The upper loudness given above for al-Husary was his loudest ayah, not the 95th percentile, until it was measured again with these.

Not measured: whether al-Shuraim keeps the separated madd short through the whole mushaf, and a phone.

### Whole suras, and Saber Abdulhakam (2026-12-30)

An ayah played from a file of its own ends in digital silence, some 0.18 s for al-Akhdar, and the room drops out between two ayat. In the files of whole suras (mp3quran.net) it is heard on. They are made smaller (AAC, 32 kbps, mono) by `tools/build_surahs.py`: 494 MB for al-Akhdar, 662 al-Husary, 444 al-Hudhaify, 286 al-Shuraim, 451 Saber Abdulhakam.

- **Where an ayah begins** is found by laying EveryAyah's file over the sura. mp3quran.net's own times are within a second or two, but up to 9 s off in al-Hudhaify's 9, which also lacks 9:129. Ayat with less room than their words need are placed again together with the one before: 9 of al-Hudhaify's moved by 0.7 to 7.3 s, 17 of al-Akhdar's by 0.2 to 0.7 s.
- **It is not always the same take.** al-Husary's 21:83 to 21:105 are another in part, with words up to 1.8 s elsewhere. Where a word is more than 0.1 s off, the ayah is timed anew: 36 ayat of al-Akhdar, 117 al-Husary, 201 al-Hudhaify, 253 al-Shuraim.
- **al-Shuraim's pauses are about 20 dB under his voice**, those of the others about 40. An ayah begun on may open with the ring of the one before.
- **Saber Abdulhakam keeps the separated madd short**: it adds 0.11 s, and 1.6 s in his other recording. Nobody has timed his words. `tools/build_words.py` lays each ayah along those of three timed qaris. Tried on suras 78, 112 and 114 of the timed ones, one from one other: word starts 10 to 20 ms off in the middle (constant offset taken out), and more than 0.2 s for 1 to 4% of words; from or to al-Husary 11%, who is therefore not one of the three. Of Saber's 77,429 words, 2,017 (2.6%) have no two of the three within 0.2 s of each other.

Not measured: Saber's word starts against a person's ear or the model.

## Ayat passed over, and words that were others altogether (2026-12-30)

Until now a gap of more than three words was never told of, and a word said in place of another only if it was a known look-alike. Both are now decided in `judge.ts`, on whole takes. Scripts in `passed/`: `takes.mjs` runs the app's own listener with the real model over spliced recordings and keeps each take, `judge.mjs` judges those again. `clips.py` fetches the ordinary readers.

- **A part passed over** (a whole ayah or more, or more than three words): the take has to be likelier without it than with it, by the margin that a word left out has (6 nats).
- **Another word**: the engine, at its strict set, flags half of the word's places or more. If the follower did not hear the word either, that is enough. If it did, two places are needed, and the take has to be 10 nats likelier with what the engine heard there: an accent also changes several letters of a word, but by less.

Told of as words, before and after. Seen: al-Akhdar and al-Husary, 10 passages, looked at while building. Held out: al-Hudhaify and al-Shuraim, 10 other passages.

| Planted | Seen | Held out |
|---|---|---|
| an ayah passed over, after a stop | 4, 20 of 20 | 7, 20 of 20 |
| the same with no stop | 5, 20 of 20 | 7, 20 of 20 |
| two ayat | 0, 12 of 12 | 0, 13 of 14 |
| 4 to 8 words inside an ayah | 0, 12 of 14 | 0, 11 of 14 |
| a word left out | 15, 15 of 16 | 14, 14 of 14 |
| the last word of an ayah left out | 20, 20 of 20 | 19, 19 of 20 |
| another word of the passage in place of one | 7, 15 of 16 | 6, 11 of 14 |
| the same for the last word of an ayah | 13, 19 of 20 | 12, 17 of 20 |

| Wrong flags over words, on correct recitation | Before | After |
|---|---|---|
| the same passages with nothing planted | 0 of 1,986 words | 0 of 1,986 |
| ordinary readers (RetaSy, labelled correct, 357 clips, 65 readers) | 3 of 1,325 | 6 of 1,325 |

- **The 10 nats were chosen on those same clips**, so 6 is a little hopeful. With no margin it was 29, most of them the first word of 1:6 as some readers say it.
- **What was missed**: two ayat between the refrains of sura 77, where the text reads the same before and after; one or two of each kind where so little was left of the passage that the reader was not found again (three of those "4 to 8 words" had nothing cut out of them, by a fault of the script).
- **Near a planted word** its neighbours are sometimes told of too: 18 words in 274 runs.
- Clips with an expected word exchanged are not in the table: most have three or four words, and the exchanged one is often the first or last, which a clip by itself cannot tell from starting late or breaking off.

Not measured: real slips, a whole page recited on purpose with an ayah left out, a phone. A reader who passes over more than 80 words is not found again, and is told nothing.

## After a qari has corrected the reader

A word left out or swapped can be said by a qari at the end of the ayah. What the reader does next was measured with the app's own listener and the real model (`prompts/after.mjs`, 2026-12-26): one word cut out of 8 ayat, by al-Akhdar and al-Husary, 16 runs of each way.

| What the reader does next | The word heard again | Words of the next ayah lost | Wrong marks in it |
|---|---|---|---|
| goes on to the next ayah | 0, rightly | 0 of 282 | 0 |
| says it with the words before it | 15 of 16 | 0 of 282 | 0 |
| says it alone | 12 of 16 | 0 of 282 | 0 |
| says it and the rest of the ayah | 14 of 16 | 0 of 282 | 0 |
| had begun the next ayah while he spoke | 2, wrongly | 8 of 234 | 2 |

- **The place stays at the end of the ayah** (`Follower.recall`), with a way back to the word. Pointing the follower back at the word instead heard it 16 times of 16, but lost 16 of the 282 words, the first in 4 runs of 16: 59:23 opens with the words 59:22 opened with, and 2:22 with a word that comes just after the gap in 2:21.
- **What was missed**: a lone min in 18:10, and the huwa of 59:22, which is also how 59:23 begins. Said alone nothing tells them apart, so the mark stays. The 2 heard wrongly, and the 8 words lost, are the same two ayat.
- **What is said over the qari is not listened to**, so it is not said to have been left out. Before that rule there were 38 wrong marks.

These are clean recordings of two reciters who say the text rightly. Not measured: ordinary readers, and a loudspeaker in a room.
