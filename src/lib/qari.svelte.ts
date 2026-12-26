// A qari's recording: played from an ayah on, with the word being said pointed out, or only for the words of a possible slip.
import { recited } from './caches.ts';
import { ayatOf, following, mushafIndex, pageData, type Times, timesOf } from './data.ts';
import { clear, els } from './dom.ts';
import { pageOf } from './find.ts';
import { t } from './i18n.ts';
import { quiet } from './listen.svelte.ts';
import { notes } from './notes.svelte.ts';
import { goPage, open } from './pager.ts';
import { prefs } from './prefs.svelte.ts';
import { BASMALA, fileOf, leadIn, opens, type Qari, wordAt } from './qaris.ts';
import type { AyahKey } from './types.ts';
import { showTip } from './ui.svelte.ts';

class Player {
	/** the ayah being recited, when playing on from one */
	k = $state<AyahKey | null>(null);
}
export const player = new Player();

const pageOfAyah = (k: AyahKey) => pageOf(mushafIndex(), ...(k.split(':').map(Number) as [number, number]));

// ---------------------------------------------------------------- the recordings
/** An ayah's recording: the one kept on this device, or else fetched and kept. */
async function recording(qari: Qari, k: AyahKey): Promise<Blob> {
	const url = fileOf(qari, k);
	const cache = 'caches' in window ? await caches.open(recited(qari)).catch(() => null) : null;
	const had = await cache?.match(url);
	if (had) return had.blob();
	const r = await fetch(url);
	if (!r.ok) throw Error(`${url}: ${r.status}`);
	await cache?.put(url, r.clone()).catch(() => {}); // no room: it plays all the same
	return r.blob();
}
let keeping = 0;
/** Keeps the rest of a page and the next one, so that a lost connection does not cut the recitation short. */
async function keep(qari: Qari, k: AyahKey) {
	const mine = ++keeping;
	const p = pageOfAyah(k);
	const page = ayatOf(p);
	for (const x of [...page.slice(page.indexOf(k)), ...(p < 604 ? ayatOf(p + 1) : [])]) {
		if (mine !== keeping) return;
		await recording(qari, x);
	}
}

// ---------------------------------------------------------------- playing
/** The shortest sound there is. Safari lets a page play later on only what has been started inside a tap. */
const NOTHING = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA==';
let audio: HTMLAudioElement | null = null;
let round = 0; // whatever was asked for before the last play or stop no longer counts
let sounding = false;
let mutedTo = 0;
/** What the microphone hears now is the qari, not the reader. */
export const overheard = () => sounding || performance.now() < mutedTo;

/** To be called inside the tap. */
function begin(): number {
	stop();
	audio ??= new Audio();
	audio.src = NOTHING;
	void audio.play().catch(() => {});
	return ++round;
}
export function stop() {
	round++;
	keeping++;
	player.k = null;
	if (els.mushaf) clear('said');
	if (sounding) mutedTo = performance.now() + 300; // the room rings on
	sounding = false;
	audio?.pause();
}
function failed(mine: number, e: unknown) {
	if (mine !== round) return;
	console.warn('qari:', e);
	stop();
	showTip(t().noQari, 4000);
}

/** Plays a recording, or a part of it in seconds, to its end. tick: told where it is, on every frame. */
async function sound(mine: number, blob: Blob, tick?: (at: number) => void, from = 0, to = Infinity) {
	const a = audio!;
	const url = URL.createObjectURL(blob);
	try {
		await new Promise<void>((done, fail) => {
			let frame = 0;
			const over = () => {
				cancelAnimationFrame(frame);
				a.onended = a.onpause = a.onerror = a.onloadedmetadata = null;
				done();
			};
			const look = () => {
				if (mine !== round) return over();
				if (a.currentTime >= to) {
					a.pause();
					return over();
				}
				tick?.(a.currentTime);
				frame = requestAnimationFrame(look);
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
			if (k === first || k === ayatOf(p)[0]) void keep(qari, k).catch(() => {});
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

/** Recites n words of an ayah from word i, with some before to lead into them. Listening goes on, without hearing it. */
export async function playWords(k: AyahKey, i: number, n: number) {
	const mine = begin();
	const { qari } = prefs;
	try {
		const p = pageOfAyah(k);
		const [blob, times, { v }] = await Promise.all([recording(qari, k), timesOf(qari, p), pageData(p)]);
		if (mine !== round) return;
		sounding = true;
		const of = times[k];
		const first = leadIn(
			v[k].w.map((w) => w.t),
			i,
		);
		const last = i + n - 1;
		const end = Math.min(of[2 * last + 1] + 12, of[2 * last + 2] ?? Infinity);
		await sound(mine, blob, undefined, Math.max(0, of[2 * first] - 5) / 100, end / 100);
		if (mine === round) stop();
	} catch (e) {
		failed(mine, e);
	}
}
