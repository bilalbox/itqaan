// Listening: words appear as they are recited. The model runs in this browser and nothing leaves the device (with the vowel
// check on, only what a reader agrees to share with Quran Lab).

import { swapsOf } from '../listen/engine.ts';
import { lab, listenTo, type Vowel } from '../listen/lab.svelte.ts';
import type { Expected, FromWorker, Heard, Swap, ToWorker } from '../listen/messages.ts';
import { asset, pageData } from './data.ts';
import { wait } from './dom.ts';
import { refOf, t } from './i18n.ts';
import { dismiss } from './menu.svelte.ts';
import { open } from './pager.ts';
import { PAGES, prefs } from './prefs.svelte.ts';
import { ayat, before, gotRight, missed, refresh, restart } from './session.ts';
import { onJumped, onRest, turn } from './turn.ts';
import type { AyahKey, WordId } from './types.ts';
import { checks, hideTip, said, shown, showTip, ui } from './ui.svelte.ts';
import { weak } from './weak.svelte.ts';

interface Item {
	k: AyahKey;
	w: number;
	id: WordId;
	p: number;
}

class Ear {
	/** wait: for permission, or the model */
	on = $state<'' | 'wait' | 'on'>('');
	/** how loud it is now, 0 to 1 */
	level = $state(0);
}
export const ear = new Ear();

let script: Item[] = []; // the words the follower expects, in order, over the pages below and the one after them
let pages: number[] = [];
let last = 0; // the last page in the script
let round = 0; // answers from before the follower was last pointed somewhere do not count
let go: object | null = null; // this time of listening; another one, or none, once it is over
let stop: (() => void) | null = null;
let lock: WakeLockSentinel | null = null;
let turning = false;

let worker: Worker | null = null;
let warm = false; // the model is loaded
const tell = (m: ToWorker, move: Transferable[] = []) => worker?.postMessage(m, move);

/** The text of some pages, as the follower wants it. */
async function lines(ps: number[]) {
	const items: Item[] = [];
	const words: Expected[] = [];
	const swaps: Swap[] = [];
	for (const p of ps) {
		if (p > PAGES) break;
		const d = await pageData(p);
		for (const k of Object.keys(d.v).sort(before)) {
			swaps.push(...swapsOf(d.v[k], words.length));
			d.v[k].w.forEach((w, i) => {
				items.push({ k, w: i, id: `${k}/${i}`, p });
				words.push({ t: w.t, a: i === 0, k });
			});
		}
	}
	return { items, words, swaps };
}
const nextWord = () => {
	const i = script.findIndex((x) => !shown.has(x.k) && !said.has(x.id));
	return i < 0 ? script.length : i;
};
/** Points the follower at the first word still hidden, after a reveal or a hide. */
export function seek() {
	if (ear.on === 'on') tell({ type: 'seek', pos: nextWord(), turn: ++round });
}
/** Gives the follower the text of the pages on screen. */
async function aim() {
	if (ear.on !== 'on') return;
	const now = open();
	const ps = [...now, now.at(-1)! + 1];
	const x = await lines(ps);
	pages = now;
	last = ps.at(-1)!;
	script = x.items;
	tell({ type: 'text', words: x.words, swaps: x.swaps, pos: nextWord(), turn: ++round });
}
onRest(() => {
	if (ear.on === 'on' && !open().some((p) => pages.includes(p))) void aim();
});

onJumped(() => seek());

export async function listen() {
	if (ear.on) return;
	const mine = {};
	go = mine;
	const over = () => go !== mine;
	ear.on = 'wait';
	hideTip();
	dismiss();
	const off = (why: string) => {
		if (over()) return;
		quiet();
		showTip(why, 4000);
	};
	const ctx = new AudioContext();
	void ctx.resume(); // inside the tap, or Safari keeps it asleep
	let stream: MediaStream;
	try {
		stream = await navigator.mediaDevices.getUserMedia({
			audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
		});
	} catch (e) {
		console.warn('listen: microphone', e);
		void ctx.close();
		off(t().noMic);
		return;
	}
	const letGo = () => {
		for (const x of stream.getTracks()) x.stop();
		void ctx.close();
	};
	if (over()) return letGo();
	stop = letGo;
	stream.getAudioTracks()[0].onended = () => off(t().noMic);
	try {
		worker ??= new Worker(new URL('../listen/worker.ts', import.meta.url), { type: 'module' });
		const w = worker;
		let early: Float32Array<ArrayBuffer>[] | null = []; // what is said while the model loads is kept, then followed
		const mic = async () => {
			await ctx.audioWorklet.addModule(asset('listen/mic.js'));
			if (over()) return;
			const node = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 0 });
			node.port.onmessage = ({ data: x }: MessageEvent<Float32Array<ArrayBuffer>>) => {
				if (over()) return;
				let sum = 0;
				for (const v of x) sum += v * v;
				ear.level = Math.max(ear.level * 0.7, Math.min(1, Math.sqrt(sum / x.length) * 9));
				if (early) early.push(x);
				else tell({ type: 'audio', x }, [x.buffer]);
			};
			ctx.createMediaStreamSource(stream).connect(node);
		};
		const model = new Promise<void>((ok, no) => {
			w.onerror = () => no(Error('worker'));
			w.onmessage = ({ data: m }: MessageEvent<FromWorker>) => {
				if (m.type === 'load' && ear.on === 'wait' && !warm)
					showTip(t().getting(Math.round(m.part * 100)), 20000);
				if (m.type === 'ready') {
					warm = true;
					ok();
				}
				if (m.type === 'error') {
					no(Error(m.message));
					off(t().noEar);
				}
				if (m.type === 'heard' && ear.on === 'on' && m.turn === round) heard(m.ev);
				if (m.type === 'take') void listenTo(m).then((xs) => vowels(m.k, xs));
			};
		});
		tell({ type: 'start', rate: ctx.sampleRate, base: new URL(asset('listen/'), location.href).href });
		await Promise.all([mic(), model]);
		if (over()) return;
		ear.on = 'on';
		await aim();
		if (over()) return;
		takes();
		restart();
		for (const x of early.slice(-120)) tell({ type: 'audio', x });
		early = null;
		showTip(prefs.vowels && lab.state === 'ready' ? t().listenTipV : t().listenTip, 4500);
		navigator.wakeLock
			?.request('screen')
			.then((l) => {
				if (over()) void l.release();
				else lock = l;
			})
			.catch(() => {});
	} catch (e) {
		console.warn('listen:', e);
		if (over()) return;
		worker?.terminate();
		worker = null;
		warm = false;
		off(t().noEar);
	}
}
export function quiet() {
	if (!ear.on) return;
	tell({ type: 'stop' });
	ear.on = '';
	ear.level = 0;
	go = null;
	round++;
	stop?.();
	stop = null;
	lock?.release().catch(() => {});
	lock = null;
	hideTip();
}
/** The follower cuts out finished ayat only while the vowel check wants them. */
export const takes = () => tell({ type: 'takes', on: prefs.vowels && lab.state === 'ready' });

const asItWas = (id: WordId) => ({ id, mark: weak.get(id), tried: weak.tried.has(id) });

function flag(i: number, n: number, alt?: string) {
	const xs = script.slice(i, i + n);
	if (xs.every((x) => shown.has(x.k) || said.has(x.id))) return; // already out: a repeat proves nothing
	const prev = xs.map((x) => asItWas(x.id));
	for (const x of xs) {
		said.add(x.id);
		checks.set(x.id, { alt, prev });
	}
	missed(
		xs[0].k,
		xs.map((x) => x.w),
	);
	navigator.vibrate?.(12);
}
function heard(events: Heard[]) {
	hideTip();
	for (const e of events) {
		if (e.type === 'skip') flag(e.i, 1);
		if (e.type === 'swap') flag(e.i, e.n, e.alt);
		if (e.type !== 'word') continue;
		const x = script[e.i];
		if (checks.has(x.id))
			checks.delete(x.id); // went back and said it right: the line goes, the shading stays
		else if (!said.has(x.id) && !shown.has(x.k)) gotRight(x.k, [x.w]);
		said.add(x.id);
	}
	for (const k of new Set(script.map((x) => x.k)))
		if (!shown.has(k) && script.every((x) => x.k !== k || said.has(x.id))) shown.add(k);
	refresh();
	const now = ayat();
	const word = events.findLast((e) => e.type === 'word');
	const end = pages.at(-1)!;
	const ahead = word !== undefined && script[word.i].p > end; // a gap may be left behind: go where the reader is
	const done = now.length > 0 && now.every((k) => shown.has(k)) && script.some((x) => x.p > end);
	if (ahead || done) void onward(ahead);
}
/** The page is recited: turn it, and keep the follower running across the turn. */
async function onward(now: boolean) {
	if (turning) return;
	turning = true;
	const from = open();
	const mine = go;
	const next = from.at(-1)! + 1;
	const add = from.length > 1 ? [next + 1, next + 2] : [next + 1];
	let x: Awaited<ReturnType<typeof lines>>;
	try {
		x = await lines(add.filter((p) => p > last));
		await wait(now ? 0 : 700);
	} catch (e) {
		console.warn('listen: next page', e); // the next word heard tries again
		return;
	} finally {
		turning = false;
	}
	if (go !== mine || !from.includes(prefs.page)) return;
	pages = from.length > 1 ? [next, next + 1] : [next];
	script.push(...x.items);
	last = add.at(-1)!;
	tell({ type: 'more', words: x.words, swaps: x.swaps });
	turn(1);
}
/** One ayah's answer from the vowel check, a moment after it was recited. */
function vowels(k: AyahKey, xs: Vowel[]) {
	if (ui.mode !== 'review' || !shown.has(k)) return;
	const fresh = xs.filter((x) => !checks.has(`${k}/${x.word}`));
	if (!fresh.length) return;
	for (const x of fresh) {
		const id = `${k}/${x.word}`;
		if (!checks.has(id)) checks.set(id, { vowel: x, prev: [asItWas(id)] });
	}
	missed(
		k,
		fresh.map((x) => x.word),
	);
	refresh();
	navigator.vibrate?.(12);
	if (!ayat().includes(k)) showTip(t().vowelAt(refOf(k)), 4000);
}
