# Pocket mode: does listening go on with the screen off?

Done, and built into itqaan: see [ADR 1](../../docs/adr/0001-web-first-with-optional-native-wrapper.md). The test page and
the test app were removed after that. They are in commit `1e6627c`: `pocket/index.html`, `src/pocket.ts` and `research/pocket/android/`,
which is the `android/` meant below. The results stand.

For issue #6. Two things to try on each phone, with the same page:

- **Chrome**: https://itqaan.23p.dev/pocket/ (linked from nowhere).
- **The Android app** in `android/`: that page in a web view, beside a foreground service of the microphone type. `android/build.sh` makes `android/dist/itqaan-pocket.apk` with the Android SDK alone. Install it with `adb install`, or copy it to the phone and open it.

The page (`src/pocket.ts`) opens the microphone and the model as itqaan does, and keeps figures only. It judges nothing.

## On each phone

Unplugged, screen lock on, battery saver off. Write what is being tried in the first field.

1. Chrome, speakerphone: Start, wait 10 s, lock, recite for 2 minutes, unlock, Stop, Copy report.
2. The app with the boxes as they come (only the service on), speakerphone: the same, 2 minutes.
3. The app, speakerphone: 30 minutes locked, reciting now and then.
4. The app, Bluetooth headset, 5 minutes. Once with the phone's own choice of microphone, once with the headset chosen in the list. The names are there after the first Start.
5. If 2 falls behind or stops: again with "Tell the page it is still on screen" ticked.
6. If the app reports pure silence: again with "Record outside the page too" ticked.

Every 30 s there is a sound: a ping, then al-Ikhlas 1 from the qari, in turn. Note whether you hear both while locked, and how the headset sounds.

## Reading the report

| | good | bad |
|---|---|---|
| `sound arrived` | about 100% | less: Android stops the page or the microphone |
| `pure silence` | 0%, in any real room | much: Android hands over silence. In the app, `"rec":"SILENCED"` says the same |
| `lost` | under 80 ms, beyond which itqaan does not judge a take | more: the phone is too busy |
| `behind` | under 2 s and steady | growing: the model cannot keep up |
| `units` | goes up while reciting | 0: nothing is heard |
| `timer` | under 1 s | much more: pings and corrections would come late |

`the microphone heard it` is a hint only: with headphones it cannot, and a voice on the same note passes for a ping.
In the app `in` is the microphone in use: `phone`, `bluetooth-call`, `bluetooth-le`.
With "Record outside the page too", `own` is how loud a recording made without the web view was. `zero` there as well: the silence is not the web view's doing. A level there while the page gets silence: capture natively, and hand it to the page.

## On an emulator (2026-12-27, Android 16, web view 133, locked for 30 s)

- Without the service Android silenced the microphone about 5 s after locking (`SILENCED`), and gave it back on unlocking. The page was told nothing.
- With it Android never did. The page went on: all the sound on time, timers late by 21 ms at most, the model under 1 s behind.
- The emulator's own microphone gave out within 3 to 25 s of each lock (I/O errors in its audio driver, in the recording outside the page as well), so that real sound goes on arriving is **not shown**. Nor is anything about a real phone's speed, Bluetooth or battery.

## Chrome on a Pixel 9 Pro XL (2026-12-27, Android 17, Chrome 159, speakerphone, locked for 3 minutes)

- **The microphone:** pure silence from 5.2 s after locking until it was unlocked. The page was told nothing (no `mute`, no `ended`).
- **The model:** kept up while on screen, but once hidden it ran at about a third of real time: 35 s behind after 50 s, and that take needed 122 s to end. So sound alone would not have been enough.
- **The qari:** paused by the phone all 3 times, as soon as he began. Whether the pings were heard, the page cannot tell.

So Chrome cannot do it, for two reasons besides the qari. In the app, watch `behind` as closely as `pure silence`.

## The app on the same Pixel (2026-12-27, web view 159, speakerphone, service on and nothing else, locked for 1:42)

- **The microphone:** all the sound arrived, none of it pure silence, 1 ms lost at most.
- **The model:** at most 0.8 s behind, 1347 letters and signs heard, the minute's take ended in 411 ms. "Tell the page it is still on screen" was not needed.
- **The qari:** played to the end, the one time he was due. Timers up to 0.75 s late in the first half minute.
- **Not settled:** the battery went from 96 to 97%, so the phone was charging. The reader was reciting during both pings, so what the microphone made of them says little.

## The app on a Galaxy A15 (2026-12-27, SM-A155F, Android 17, web view 159, speakerphone, only the service on, locked for 2:46)

- **The microphone:** all the sound arrived, none of it pure silence, 10 ms lost at most.
- **The model:** at most 1.2 s behind and not growing, 2451 letters and signs heard, a minute's take ended in 383 and 472 ms.
- **The sounds:** the qari played to the end 2 of 2. At all 3 pings the note rose by 18 to 26 dB in the microphone, during recitation, so they most likely sounded.
- The battery went from 87 to 86%: too short a run to say what an hour costs.
- Not tried here: judging a take while locked, which itqaan does in a worker of its own, and turning pages.

## The app on the Pixel with an Anker Soundcore headset (2026-12-27, the phone's own choice of microphone, only the service on, locked for 1:55)

- **Which microphone:** the headset's, by itself. Input and output were both on the Bluetooth call link (`in` and `call`: `bluetooth-call`), and the qari sounded muffled, but clear enough for this use.
- **The microphone:** all the sound arrived, none of it pure silence, 20 ms lost at most. **The model:** at most 0.9 s behind, 1928 letters and signs heard, takes ended in 389 and 237 ms.
- **The qari:** played to the end 2 of 2. The pings cannot be told from this report: with a headset the microphone should not hear them.
- The screen was lit in 13 of the 23 rows while locked: it had been touched, not unlocked. The rows with it off were no worse.
- Not measured: whether a headset's microphone brings more false flags.

## The app on the A15 with the same headset (2026-12-27, the phone's own choice of microphone, only the service on, locked for 1:49)

- **Which microphone:** the headset's, by itself, on the Bluetooth call link, as on the Pixel.
- **The microphone:** all the sound arrived, none of it pure silence, 7 ms lost at most. **The model:** at most 1.0 s behind, 1665 letters and signs heard, a minute's take ended in 593 ms.
- **The qari:** played to the end, the one time he was due.
- For about 15 s in the middle (0:37 to 0:52) little was heard, 11 to 38 units a row, though the sound was as loud as before. Whether the reader had paused is not known.

## When something goes wrong while listening (2026-12-27, emulator, Android 16, web view 133)

A page that does nothing but ask for the service, in the app before and after the changes of that day. The page process was killed with the screen off.

| | Before | After |
|---|---|---|
| the page is left or loaded again | the service stayed on, and Stop did nothing | the service ends |
| the page hangs, and Stop is pressed | nothing happened | ends after 3 s, and the page is loaded again |
| the page's process is killed | the service ended, and nobody was told | the same, with a notification (and a tone, not listened to here) |

## Listen while locked (2026-12-29, emulator, Android 16, web view 133, locked for 22 s)

The report was of a real phone: in Voice mode's Listen the qari paused after every ayah once the phone was locked. Listen had no service.

| | Without a service | With one of the media kind |
|---|---|---|
| the ayah playing when it is locked | plays to its end | plays to its end |
| the next one | paused as it begins | plays, and so do those after it, into the next sura |
| pause, play, next, previous and stop from the media controls | none | all do what they say |

Not tried here: a real phone, or Android 17, which is stricter about sound from the background.

## What an hour costs

Not measured: it takes a phone, unplugged. In the app's report `mAh` is what is left in the battery and `heat` the thermal state (0: none): lock it for 30 minutes and take the last `mAh` from the first. `charging` in a row makes it void.

What is known: Quran Lab gives 31 to 38 ms for each 320 ms of sound in WebAssembly, one thread, on a desktop i9-14900KF, and 6 ms for their native engine on a Pixel 10 (`AGENTS.md` of tajweedformer-web and -android 4.1.2; how many threads the 6 ms take is not said). So the web engine is likely most of what listening costs, and the native one much cheaper.

## So

The thin app is enough: no need of Quran Lab's native SDK for the microphone or to keep up. For the battery it may be worth it: see above. Still open: half an hour or more locked and unplugged, calls and other interruptions, false flags with a headset's microphone, and itqaan itself (judging, turning pages, corrections) while locked.
