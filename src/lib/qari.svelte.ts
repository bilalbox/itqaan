// A qari's recording: played from an ayah on, with the word being said pointed out, or only for the words of a possible slip.
import { often } from './beat.ts';
import { ayatOf, following, pageData, pageOfAyah, type Times, timesOf } from './data.ts';
import { clear, els, wait } from './dom.ts';
import { t } from './i18n.ts';
import { quiet } from './listen.svelte.ts';
import { notes } from './notes.svelte.ts';
import { bring, goPage, open } from './pager.ts';
import { prefs } from './prefs.svelte.ts';
import { BASMALA, opens, phrases, type Qari, type Span, wordAt } from './qaris.ts';
import { keepAhead, keepNoMore, recording, type Said, said } from './recordings.ts';
import { ayahAt, beginsAt, endsAt, keepSura, numbers, runEnd, sura, wholeSuras } from './surahs.svelte.ts';
import type { AyahKey } from './types.ts';
import { showTip } from './ui.svelte.ts';

class Player {
	/** the ayah being recited, when playing on from one */
	k = $state<AyahKey | null>(null);
	/** correcting the reader, unasked */
	prompting = $state(false);
}
export const player = new Player();

// ---------------------------------------------------------------- playing
/** The shortest sound there is. Safari lets a page play later on only what has been started inside a tap. */
const NOTHING = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA==';
let audio: HTMLAudioElement | null = null;
let round = 0; // whatever was asked for before the last play or stop no longer counts
let sounding = false;
let mutedTo = 0;
/** Voice mode: the recording loaded now, kept through a pause, and those that follow it */
let heldUrl: string | null = null;
let queue: Blob[] = [];
/** what of it is to be heard, when it is a whole sura */
let within: Within | null = null;
interface Within {
	from: number;
	to: number;
	tick: (at: number, a: HTMLAudioElement) => void;
}
let pausing = false;
/** What the microphone hears now is the qari, not the reader. */
export const overheard = () => sounding || performance.now() < mutedTo;

function dropHeld() {
	if (heldUrl) URL.revokeObjectURL(heldUrl);
	heldUrl = null;
	queue = [];
	within = null;
}

/** Makes it possible to play later on: to be called inside the tap. */
export function prime() {
	audio ??= new Audio();
	audio.src = NOTHING;
	void audio.play().catch(() => {});
}
/** To be called inside the tap. */
function begin(): number {
	silence();
	prime();
	return ++round;
}
/** Ends what is playing, and what is being fetched for later. */
export function stop() {
	keepNoMore();
	silence();
}
/** Ends what is playing. */
export function silence() {
	round++;
	pausing = false;
	player.k = null;
	player.prompting = false;
	if (els.mushaf) clear('said');
	if (sounding) mutedTo = performance.now() + 300; // the room rings on
	sounding = false;
	audio?.pause();
	dropHeld();
}
/** Pauses Voice mode playback where it is. False when nothing was loaded yet: then there is nothing for resumeVoice() to go on with. */
export function pauseVoice(): boolean {
	pausing = true;
	round++;
	if (sounding) mutedTo = performance.now() + 300;
	sounding = false;
	audio?.pause();
	return heldUrl !== null;
}
function failed(mine: number, e: unknown) {
	if (mine !== round) return;
	console.warn('qari:', e);
	stop();
	showTip(t().noQari, 4000);
}

/**
 * What one playing listens for. There is one <audio> for all of them, and one that was broken off may end only after the next has
 * begun: each lets go of its own, never of another's.
 */
function ears(a: HTMLAudioElement) {
	const mine = new AbortController();
	return {
		on: (event: 'ended' | 'pause' | 'error' | 'loadedmetadata', f: () => void) =>
			a.addEventListener(event, f, { signal: mine.signal }),
		off: () => mine.abort(),
	};
}
const EARLY = 0.05; // seconds: while hidden he is looked at only every tenth of one, and must not begin the next word
/** Plays a recording, or a part of it in seconds, to its end. tick: told where it is, on every frame. */
async function sound(mine: number, blob: Blob, tick?: (at: number) => void, from = 0, to = Infinity) {
	const a = audio!;
	const url = URL.createObjectURL(blob);
	try {
		await new Promise<void>((done, fail) => {
			let rest = () => {};
			const { on, off } = ears(a);
			const over = () => {
				rest();
				off();
				done();
			};
			const look = () => {
				if (mine !== round) return over();
				if (a.currentTime >= to - (document.hidden ? EARLY : 0)) {
					a.pause();
					return over();
				}
				tick?.(a.currentTime);
			};
			const broken = (e: unknown) => {
				rest();
				off();
				fail(e);
			};
			on('ended', over);
			on('error', () => (mine === round ? broken(a.error ?? Error('it cannot be played')) : over()));
			a.src = url;
			on('loadedmetadata', () => {
				if (mine !== round) return over(); // stopped while it was loading
				if (from) a.currentTime = from;
				a.play().then(() => {
					if (mine !== round) return over();
					// a call, or headphones pulled out: it does not go on by itself
					on('pause', () => {
						if (a.ended) return;
						over();
						if (mine === round) stop();
					});
					rest = often(look);
					look();
				}, broken);
			});
		});
	} finally {
		URL.revokeObjectURL(url);
	}
}
function point(k: AyahKey, i: number) {
	clear('said');
	for (const w of els.mushaf.querySelectorAll(`.w[data-k="${k}"][data-w="${i}"]`)) {
		w.classList.add('said');
		bring(w);
	}
}

const SOON = 60; // seconds before a sura ends that the next is fetched
/** Called with where he is: has the next sura kept in time, and not before it is likely to be wanted. */
function keepNext(qari: Qari, s: number | null) {
	let asked = s === null;
	return (at: number, a: HTMLAudioElement) => {
		if (asked || a.duration - at > SOON) return;
		asked = true;
		void keepSura(qari, s!);
	};
}
/** The same as playFrom, from the recordings of whole suras. */
async function playSuras(mine: number, qari: Qari, first: AyahKey) {
	const [s1, a1] = numbers(first);
	for (let s = s1; s <= 114; s++) {
		const { blob, starts, speed, words } = await sura(qari, s);
		if (mine !== round) return;
		const next = keepNext(qari, s < 114 ? s + 1 : null);
		let k: AyahKey | null = null;
		let of: number[] = [];
		let word = -1;
		await sound(
			mine,
			blob,
			(now) => {
				next(now, audio!);
				const a = ayahAt(starts, now * 100);
				if (k !== `${s}:${a}`) {
					const here: AyahKey = `${s}:${a}`;
					k = here;
					clear('said');
					of = [];
					word = -1;
					const p = pageOfAyah(here);
					timesOf(qari, p).then(
						(times) => {
							if (k === here) of = words[here] ?? times[here] ?? [];
						},
						() => {}, // it still plays, without the word pointed out
					);
					if (here !== first) follow(p);
					player.k = here;
				}
				const i = wordAt(of, (now * 100 - starts[a - 1]) / speed(a));
				if (i === word) return;
				word = i;
				point(k, i);
			},
			s === s1 ? beginsAt(starts, a1) : 0,
		);
		if (mine !== round) return;
		clear('said');
	}
	stop();
}
/** Goes on to the next page with a reader who is following, not one who is elsewhere or reading the notes. */
function follow(p: number) {
	const here = open();
	if (!here.includes(p) && here.includes(p - 1) && !notes.sel) goPage(p, true);
}

/** Recites from an ayah on, turning the pages, until it is stopped or the mushaf ends. */
export async function playFrom(first: AyahKey) {
	quiet(); // or he would be taken for the reader
	const mine = begin();
	const { qari } = prefs;
	keepNoMore(); // what is kept ahead of another place would hold this one up
	player.k = first;
	sounding = true;
	try {
		if (wholeSuras(qari)) return await playSuras(mine, qari, first);
		for (let k: AyahKey | null = first; k; k = following(k)) {
			const p = pageOfAyah(k);
			const [blob, times, basmala] = await Promise.all([
				recording(qari, k),
				timesOf(qari, p).catch((): Times => ({})), // it still plays, without the word pointed out
				opens(k) ? recording(qari, BASMALA) : null,
			]);
			if (mine !== round) return;
			if (k === first || k === ayatOf(p)[0]) void keepAhead(qari, k);
			if (k !== first) follow(p);
			player.k = k;
			if (basmala) await sound(mine, basmala);
			if (mine !== round) return;
			let at = -1;
			const of = times[k] ?? [];
			await sound(mine, blob, (now) => {
				const i = wordAt(of, now * 100);
				if (i === at) return;
				at = i;
				point(k!, i);
			});
			if (mine !== round) return;
			clear('said');
		}
		stop();
	} catch (e) {
		failed(mine, e);
	}
}

/** When words of an ayah are said, in seconds, with a little room around them. times: as timesOf() has them, for that ayah. */
const between = (it: Said, times: number[], from: number, to: number): [from: number, to: number] => [
	Math.max(it.begins, it.at(times[2 * from] - 5)),
	Math.min(it.ends, it.at(Math.min(times[2 * to + 1] + 12, times[2 * to + 2] ?? Infinity))),
];
/** A part of an ayah, ready to be played, with each word pointed out. */
async function clip(qari: Qari, spans: Span[]) {
	const { k } = spans[0];
	const p = pageOfAyah(k);
	const [it, times, { v }] = await Promise.all([said(qari, k), timesOf(qari, p), pageData(p)]);
	const of = it.times ?? times[k];
	const parts = phrases(
		spans,
		v[k].w.map((w) => w.t),
	);
	return async (mine: number) => {
		for (const [n, { from, to }] of parts.entries()) {
			if (n) await wait(400);
			if (mine !== round) return;
			await sound(
				mine,
				it.blob,
				(now) => point(k, Math.max(from, wordAt(of, it.word(now)))),
				...between(it, of, from, to),
			);
		}
	};
}
/** Recites n words of an ayah from word i, with some before to lead into them. Listening goes on, without hearing it. */
export async function playWords(k: AyahKey, i: number, n: number) {
	const mine = begin();
	try {
		const play = await clip(prefs.qari, [{ k, from: i, to: i + n - 1 }]);
		if (mine !== round) return;
		sounding = true;
		await play(mine);
		if (mine === round) silence();
	} catch (e) {
		failed(mine, e);
	}
}
/**
 * Corrects a reader who is not looking. ready: asked once it could begin, as they may have gone on by then. Says whether it was
 * told, has to wait, or cannot be: then the ping has to do.
 */
export async function correct(spans: Span[], ready: () => boolean): Promise<'told' | 'later' | 'never'> {
	let mine = 0;
	try {
		const ayat = [...new Set(spans.map((x) => x.k))];
		const clips = await Promise.all(
			ayat.map((k) =>
				clip(
					prefs.qari,
					spans.filter((x) => x.k === k),
				),
			),
		);
		if (overheard() || !ready()) return 'later';
		silence();
		mine = ++round;
		sounding = player.prompting = true;
		for (const [n, play] of clips.entries()) {
			if (n) await wait(400);
			if (mine === round) await play(mine);
		}
		return 'told';
	} catch (e) {
		console.warn('qari:', e);
		return 'never';
	} finally {
		if (mine && mine === round) silence();
	}
}

export type VoicePlayResult = 'done' | 'paused' | 'stopped' | 'error';

/** What Voice mode's Listen is playing goes at the chosen speed, at once. Everything else is heard as it was recited. */
export function pace() {
	if (audio && heldUrl) audio.playbackRate = prefs.speed;
}
/** Plays what is loaded, or a blob it loads first, to its end or until it is paused. It stays loaded, to go on from there. */
function playHeld(
	mine: number,
	blob: Blob | null,
	onExternalPause?: () => void,
): Promise<'done' | 'paused' | 'stopped'> {
	const a = audio!;
	if (blob) {
		if (heldUrl) URL.revokeObjectURL(heldUrl);
		heldUrl = URL.createObjectURL(blob);
		a.src = heldUrl; // which also sets the speed back to 1
	}
	pace();
	return new Promise((done, fail) => {
		const { on, off } = ears(a);
		const { from = 0, to = Infinity, tick } = within ?? {};
		let rest = () => {};
		const finish = (how: 'done' | 'paused' | 'stopped') => {
			rest();
			off();
			done(how);
		};
		const broken = (e: unknown) => {
			rest();
			off();
			fail(e);
		};
		const look = () => {
			if (mine !== round) return;
			if (a.currentTime < to) return tick?.(a.currentTime, a);
			finish('done');
			a.pause();
		};
		on('ended', () => finish(mine === round ? 'done' : 'stopped'));
		on('error', () => (mine === round ? broken(a.error ?? Error('it cannot be played')) : finish('stopped')));
		on('pause', () => {
			if (a.ended) return;
			if (pausing) return finish('paused');
			if (mine !== round) return finish('stopped');
			pauseVoice(); // a call, or headphones pulled out
			finish('paused');
			onExternalPause?.();
		});
		const start = () => {
			if (mine !== round) return finish(pausing ? 'paused' : 'stopped');
			if (blob && from) a.currentTime = from;
			if (tick) rest = often(look);
			a.play().catch(broken);
		};
		if (blob) on('loadedmetadata', start);
		else start();
	});
}
/** Plays what is loaded, or first, and then the queue. */
async function playQueue(
	mine: number,
	first: Blob | null,
	onExternalPause?: () => void,
): Promise<VoicePlayResult> {
	for (let blob: Blob | null | undefined = first; blob !== undefined; blob = queue.shift()) {
		const how = await playHeld(mine, blob, onExternalPause);
		if (how !== 'done') return how;
		if (mine !== round) return 'stopped';
	}
	sounding = false;
	dropHeld();
	return 'done';
}

/** Plays one ayah, and its basmala when it opens a surah, for Voice mode Listen. */
export async function playVoiceAyah(k: AyahKey, onExternalPause?: () => void): Promise<VoicePlayResult> {
	const mine = begin();
	const { qari } = prefs;
	sounding = true;
	try {
		const [blob, basmala] = await Promise.all([
			recording(qari, k),
			opens(k) ? recording(qari, BASMALA) : null,
		]);
		if (mine !== round) return 'stopped';
		queue = basmala ? [blob] : [];
		return await playQueue(mine, basmala ?? blob, onExternalPause);
	} catch (e) {
		failed(mine, e);
		return 'error';
	}
}
/**
 * The same for the ayat from the nth on that are in one sura, from the recording of the whole of it: nothing begins anew between
 * them. at: told of each as it begins.
 */
export async function playVoiceSura(
	ayat: readonly AyahKey[],
	n: number,
	at: (n: number) => void,
	onExternalPause?: () => void,
): Promise<VoicePlayResult> {
	const mine = begin();
	const { qari } = prefs;
	const [s, first] = numbers(ayat[n]);
	const end = runEnd(ayat, n);
	sounding = true;
	try {
		const { blob, starts } = await sura(qari, s);
		if (mine !== round) return 'stopped';
		const next = keepNext(qari, end + 1 < ayat.length ? numbers(ayat[end + 1])[0] : null);
		let now = n;
		within = {
			from: beginsAt(starts, first),
			to: endsAt(starts, first + end - n),
			tick: (time, a) => {
				next(time, a);
				const i = Math.min(end, Math.max(n, n + ayahAt(starts, time * 100) - first));
				if (i === now) return;
				now = i;
				at(i);
			},
		};
		return await playQueue(mine, blob, onExternalPause);
	} catch (e) {
		failed(mine, e);
		return 'error';
	}
}
/** Goes on from where pauseVoice() left off. */
export async function resumeVoice(onExternalPause?: () => void): Promise<VoicePlayResult> {
	if (!audio || !heldUrl) return 'stopped';
	pausing = false;
	const mine = ++round;
	sounding = true;
	try {
		return await playQueue(mine, null, onExternalPause);
	} catch (e) {
		failed(mine, e);
		return 'error';
	}
}

/**
 * Says words of an ayah and no more, for an Ask me opening or Prompt me. withBasmala: says it first where the ayah opens a surah.
 * The microphone ignores the qari: see overheard().
 */
export async function playVoiceSegment(
	{ k, from, to }: Span,
	withBasmala = false,
): Promise<'done' | 'stopped' | 'error'> {
	const mine = begin();
	const { qari } = prefs;
	sounding = true;
	try {
		const [it, times] = await Promise.all([said(qari, k), timesOf(qari, pageOfAyah(k))]);
		const basmala = withBasmala && opens(k);
		const before = basmala && it.basmala === null ? await recording(qari, BASMALA) : null;
		if (mine !== round) return 'stopped';
		if (before) {
			await sound(mine, before);
			if (mine !== round) return 'stopped';
		}
		const of = it.times ?? times[k];
		const whole = from === 0 && 2 * to + 2 >= of.length;
		let [begins, ends] = whole ? [it.begins, it.ends] : between(it, of, from, to);
		if (basmala && it.basmala !== null) begins = it.basmala;
		await sound(mine, it.blob, undefined, begins, ends);
		if (mine !== round) return 'stopped';
		silence();
		return 'done';
	} catch (e) {
		failed(mine, e);
		return 'error';
	}
}
