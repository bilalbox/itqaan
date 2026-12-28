---
status: accepted
date: 2026-12-27
---

# Itqaan is a web app first, with an optional native wrapper

Itqaan is one cross-platform PWA. A thin native app may wrap it to do what a browser cannot, and today that is one thing: to go on while the phone is locked, on Android, with listening and with Listen. Features are made for the web first and never depend on the wrapper, so that they reach every device from one codebase and one deploy.

## What this asks of a change

- A feature goes in the web app, and works in a plain browser. The wrapper gets only what the web platform cannot do.
- The page asks whether the wrapper is there and does without it if not. All of that is in `src/lib/pocket.ts`.
- The wrapper holds no copy of the mushaf, the following or the judging. It opens the live site, so a deploy reaches its users too, and the site has to go on working with wrappers installed earlier.
- The wrapper may also update itself, as it comes from GitHub and no store does it. It fetches one fixed address, only when asked, and Android checks the signature. A build for Google Play would have to go without.
- Another small benefit may be added to the wrapper when it is found, on the same terms. So may a wrapper for another platform: only Android has one now.

## Considered options

- **The PWA alone.** On the Pixel tried, Chrome gave the page silence about 5 seconds after locking, and slowed the model to a third of real time. Nothing in the page can change that.
- **A full native app.** It would mean building the interface, the following and the corrections again, then making each improvement twice. In short locked tests the wrapped page got all the sound and kept up, on a Pixel 9 Pro XL and on a Galaxy A15, a modest phone.
- **The microphone and the model native, the rest web.** Put off, not ruled out. Quran Lab's figures suggest that its native engine costs far less battery, but they come from different machines, and what itqaan costs on a phone is not measured.

The measurements are in [research/pocket](../../research/pocket/README.md).

## Consequences

- Listen needs the wrapper on Android too. Since Android 15 an app that is not on screen may begin to play only while it runs a foreground service, so without one a locked phone finishes the ayah it is playing and refuses the next. The service for it is of the media kind and asks for no microphone.
- Listening while locked is for Android only, for now. Elsewhere listening stops when the page is hidden.
- The app needs Android 10 and a web view of version 123 or later.
- To be looked at again if long locked sessions cost too much battery, heat the phone or are cut off by Android, or if a phone worth supporting cannot keep up. The first step then is the third option, not a full native app.
