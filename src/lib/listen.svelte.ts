// Listening: words appear as they are recited. The model runs in this browser and nothing leaves the device (with the vowel
// check on, only what a reader agrees to share with Quran Lab).

import { lab, listenTo, type Vowel } from '../listen/lab.svelte.ts';
import type { FromWorker, Heard, ToWorker } from '../listen/messages.ts';
import { asset, pageData } from './data.ts';
import { wait } from './dom.ts';
import { refOf, t } from './i18n.ts';
import { dismiss } from './menu.svelte.ts';
import { open } from './pager.ts';
import { prefs } from './prefs.svelte.ts';
import { recitation, type Heard as Slips } from './recitation.ts';
import { Script } from './script.ts';
import { onRest, turn } from './turn.ts';
import type { AyahKey } from './types.ts';
import { hideTip, showTip, ui } from './ui.svelte.ts';
import { ayat, explain } from './view.ts';

class Ear {
	/** wait: for permission, or the model */
	on = $state<'' | 'wait' | 'on'>('');
	/** how loud it is now, 0 to 1 */
	level = $state(0);
}
export const ear = new Ear();

const script = new Script(pageData, recitation, wait);
let round = 0; // answers from before the follower was last pointed somewhere do not count
let go: object | null = null; // this time of listening; another one, or none, once it is over
let stop: (() => void) | null = null;
let lock: WakeLockSentinel | null = null;

let worker: Worker | null = null;
let warm = false; // the model is loaded
const tell = (m: ToWorker, move: Transferable[] = []) => worker?.postMessage(m, move);

/** Points the follower at the first word still hidden, after a reveal or a hide. */
export function seek() {
	if (ear.on === 'on') tell({ type: 'seek', pos: script.next(), turn: ++round });
}
/** Gives the follower the text of the pages on screen. */
async function aim() {
	if (ear.on !== 'on') return;
	const x = await script.aim(open());
	if (x && ear.on === 'on') tell({ type: 'text', ...x, pos: script.next(), turn: ++round });
}
onRest(() => {
	if (ear.on === 'on' && !script.follows(open())) void aim().catch((e) => console.warn('listen: pages', e));
});
recitation.onMove(seek);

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
		recitation.restart();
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

/** Says that something may have been a slip. */
function mind(o: Slips) {
	if (o.slips) navigator.vibrate?.(12);
	explain(o.first);
}
function heard(events: Heard[]) {
	hideTip();
	const out = script.heard(events, ayat);
	mind(out);
	if (out.turn) void onward(out.turn);
}
/** The page is recited: turn it. */
async function onward(when: 'soon' | 'now') {
	const from = open();
	const mine = go;
	const x = await script.onward(when, from, () => go === mine && from.includes(prefs.page));
	if (!x) return;
	tell({ type: 'more', ...x });
	turn(1);
}
/** One ayah's answer from the vowel check, a moment after it was recited. */
function vowels(k: AyahKey, xs: Vowel[]) {
	if (ui.mode !== 'review') return;
	const o = recitation.doubted(k, xs);
	mind(o);
	if (o.slips && !ayat().includes(k)) showTip(t().vowelAt(refOf(k)), 4000);
}
