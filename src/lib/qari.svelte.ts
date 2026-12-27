// A qari's recording: played from an ayah on, with the word being said pointed out, or only for the words of a possible slip.
import { often } from './beat.ts';
import { ayatOf, following, pageData, pageOfAyah, type Times, timesOf } from './data.ts';
import { clear, els, wait } from './dom.ts';
import { t } from './i18n.ts';
import { quiet } from './listen.svelte.ts';
import { notes } from './notes.svelte.ts';
import { goPage, open } from './pager.ts';
import { prefs } from './prefs.svelte.ts';
import { BASMALA, opens, phrases, type Qari, type Span, wordAt } from './qaris.ts';
import { keepAhead, keepNoMore, recording } from './recordings.ts';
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
let heldUrl: string | null = null;
let pausedQueue: Blob[] = [];
let pausing = false;
/** What the microphone hears now is the qari, not the reader. */
export const overheard = () => sounding || performance.now() < mutedTo;

function dropHeld() {
	if (heldUrl) URL.revokeObjectURL(heldUrl);
	heldUrl = null;
	pausedQueue = [];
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
/** Pauses Voice mode playback without discarding the loaded position so resumeVoice() can continue. */
export function pauseVoice() {
	pausing = true;
	round++;
	if (sounding) mutedTo = performance.now() + 300;
	sounding = false;
	audio?.pause();
}
function failed(mine: number, e: unknown) {
	if (mine !== round) return;
	console.warn('qari:', e);
	stop();
	showTip(t().noQari, 4000);
}

const EARLY = 0.05; // seconds: while hidden he is looked at only every tenth of one, and must not begin the next word
/** Plays a recording, or a part of it in seconds, to its end. tick: told where it is, on every frame. */
async function sound(mine: number, blob: Blob, tick?: (at: number) => void, from = 0, to = Infinity) {
	const a = audio!;
	const url = URL.createObjectURL(blob);
	try {
		await new Promise<void>((done, fail) => {
			let rest = () => {};
			const over = () => {
				rest();
				a.onended = a.onpause = a.onerror = a.onloadedmetadata = null;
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
			a.onended = over;
			a.onerror = () => {
				over();
				fail(a.error ?? Error('it cannot be played'));
			};
			a.src = url;
			a.onloadedmetadata = () => {
				if (mine !== round) return over(); // stopped while it was loading
				if (from) a.currentTime = from;
				a.play().then(() => {
					// a call, or headphones pulled out: it does not go on by itself
					a.onpause = () => {
						if (a.ended) return;
						over();
						if (mine === round) stop();
					};
					rest = often(look);
					look();
				}, fail);
			};
		});
	} finally {
		URL.revokeObjectURL(url);
	}
}
function point(k: AyahKey, i: number) {
	clear('said');
	for (const w of els.mushaf.querySelectorAll(`.w[data-k="${k}"][data-w="${i}"]`)) w.classList.add('said');
}

/** Recites from an ayah on, turning the pages, until it is stopped or the mushaf ends. */
export async function playFrom(first: AyahKey) {
	quiet(); // or he would be taken for the reader
	const mine = begin();
	const { qari } = prefs;
	player.k = first;
	sounding = true;
	try {
		for (let k: AyahKey | null = first; k; k = following(k)) {
			const p = pageOfAyah(k);
			const [blob, times, basmala] = await Promise.all([
				recording(qari, k),
				timesOf(qari, p).catch((): Times => ({})), // it still plays, without the word pointed out
				opens(k) ? recording(qari, BASMALA) : null,
			]);
			if (mine !== round) return;
			if (k === first || k === ayatOf(p)[0]) void keepAhead(qari, k);
			// goes on to the next page with a reader who is following, not one who is elsewhere or reading the notes
			const here = open();
			if (k !== first && !here.includes(p) && here.includes(p - 1) && !notes.sel) goPage(p, true);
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

/** A part of an ayah, ready to be played, with each word pointed out. */
async function clip(qari: Qari, spans: Span[]) {
	const { k } = spans[0];
	const p = pageOfAyah(k);
	const [blob, times, { v }] = await Promise.all([recording(qari, k), timesOf(qari, p), pageData(p)]);
	const of = times[k];
	const parts = phrases(
		spans,
		v[k].w.map((w) => w.t),
	);
	return async (mine: number) => {
		for (const [n, { from, to }] of parts.entries()) {
			if (n) await wait(400);
			if (mine !== round) return;
			const end = Math.min(of[2 * to + 1] + 12, of[2 * to + 2] ?? Infinity);
			await sound(
				mine,
				blob,
				(now) => point(k, Math.max(from, wordAt(of, now * 100))),
				Math.max(0, of[2 * from] - 5) / 100,
				end / 100,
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

/** Plays a blob for Voice mode Listen, keeping its URL alive if paused so resumeVoice can continue from the same spot. */
async function voiceBlob(
	mine: number,
	blob: Blob | null,
	onExternalPause?: () => void,
): Promise<'done' | 'paused' | 'stopped'> {
	const a = audio!;
	if (blob) {
		if (heldUrl) URL.revokeObjectURL(heldUrl);
		heldUrl = URL.createObjectURL(blob);
		a.src = heldUrl;
	}
	return new Promise<'done' | 'paused' | 'stopped'>((done, fail) => {
		const clean = () => {
			a.onended = a.onpause = a.onerror = a.onloadedmetadata = null;
		};
		const finish = (how: 'done' | 'paused' | 'stopped') => {
			clean();
			done(how);
		};
		a.onended = () => finish('done');
		a.onerror = () => {
			clean();
			fail(a.error ?? Error('it cannot be played'));
		};
		a.onpause = () => {
			if (a.ended) return;
			if (pausing) return finish('paused');
			if (mine !== round) return finish('stopped');
			// external pause (headset unplugged, OS call)
			pausing = true;
			round++;
			if (sounding) mutedTo = performance.now() + 300;
			sounding = false;
			finish('paused');
			onExternalPause?.();
		};
		const startPlay = () => {
			if (mine !== round) return finish('stopped');
			a.play().catch((e) => {
				clean();
				fail(e);
			});
		};
		if (blob) a.onloadedmetadata = startPlay;
		else startPlay();
	});
}

/** Plays one ayah (and its basmala when opening a surah) for Voice mode Listen. */
export async function playVoiceAyah(
	k: AyahKey,
	withBasmala: boolean,
	onExternalPause?: () => void,
): Promise<VoicePlayResult> {
	const mine = begin();
	const { qari } = prefs;
	sounding = true;
	try {
		const [blob, basmala] = await Promise.all([
			recording(qari, k),
			withBasmala && opens(k) ? recording(qari, BASMALA) : null,
		]);
		if (mine !== round) return pausing ? 'paused' : 'stopped';
		const queue = basmala ? [basmala, blob] : [blob];
		for (let i = 0; i < queue.length; i++) {
			const res = await voiceBlob(mine, queue[i], onExternalPause);
			if (res === 'paused') {
				pausedQueue = queue.slice(i + 1);
				return 'paused';
			}
			if (res !== 'done' || mine !== round) return 'stopped';
		}
		if (mine === round) {
			sounding = false;
			dropHeld();
		}
		return 'done';
	} catch (e) {
		failed(mine, e);
		return 'error';
	}
}

/** Resumes a paused Voice mode Listen ayah from where it paused. */
export async function resumeVoice(onExternalPause?: () => void): Promise<VoicePlayResult> {
	if (!audio || !heldUrl) return 'stopped';
	pausing = false;
	const mine = ++round;
	sounding = true;
	try {
		const first = await voiceBlob(mine, null, onExternalPause);
		if (first === 'paused') return 'paused';
		if (first !== 'done' || mine !== round) return 'stopped';
		const rest = pausedQueue;
		pausedQueue = [];
		for (let i = 0; i < rest.length; i++) {
			const res = await voiceBlob(mine, rest[i], onExternalPause);
			if (res === 'paused') {
				pausedQueue = rest.slice(i + 1);
				return 'paused';
			}
			if (res !== 'done' || mine !== round) return 'stopped';
		}
		if (mine === round) {
			sounding = false;
			dropHeld();
		}
		return 'done';
	} catch (e) {
		failed(mine, e);
		return 'error';
	}
}

/**
 * Plays an exact word span [from..to] of an ayah (with optional basmala before a surah's first ayah), with no lead-in.
 * Used for Ask me openings and Prompt me. Microphone ignores the qari via overheard().
 */
export async function playVoiceSegment(
	k: AyahKey,
	from: number,
	to: number,
	withBasmala = false,
): Promise<'done' | 'stopped' | 'error'> {
	const mine = begin();
	const { qari } = prefs;
	sounding = true;
	try {
		const p = pageOfAyah(k);
		const [blob, times, basmala] = await Promise.all([
			recording(qari, k),
			timesOf(qari, p),
			withBasmala && opens(k) ? recording(qari, BASMALA) : null,
		]);
		if (mine !== round) return 'stopped';
		if (basmala) {
			await sound(mine, basmala);
			if (mine !== round) return 'stopped';
		}
		const of = times[k] ?? [];
		const whole = from === 0 && (!of.length || 2 * to + 2 >= of.length);
		const start = whole ? 0 : Math.max(0, (of[2 * from] ?? 0) - 5) / 100;
		const end = whole ? Infinity : Math.min((of[2 * to + 1] ?? 9e9) + 12, of[2 * to + 2] ?? Infinity) / 100;
		await sound(mine, blob, undefined, start, end);
		if (mine !== round) return 'stopped';
		silence();
		return 'done';
	} catch (e) {
		failed(mine, e);
		return 'error';
	}
}
