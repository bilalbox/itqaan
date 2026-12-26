// Listening: words appear as they are recited, and once an ayah is over, what may have been a slip is pointed out. The model
// runs in this browser; Quran Lab gets only what a reader agrees to share with them, and anonymous counts.

import { type Event, Listener, type Sound } from '../listen/listener.ts';
import { canListen, judgeTake, openModel, openSession, voice, write } from '../listen/model.svelte.ts';
import { Pings, play, Quiet, rest, ringing, wake } from './cues.ts';
import { asset, ayatOf, pageData } from './data.ts';
import { wait } from './dom.ts';
import { refOf, t } from './i18n.ts';
import { dismiss } from './menu.svelte.ts';
import { open } from './pager.ts';
import { prefs, save } from './prefs.svelte.ts';
import { Prompts } from './prompts.ts';
import { correct, stop as hush, keep, overheard, prime } from './qari.svelte.ts';
import { recitation, type Heard as Slips } from './recitation.ts';
import { Script, type Text } from './script.ts';
import { onRest, turn } from './turn.ts';
import type { AyahKey } from './types.ts';
import { hideTip, showTip, ui } from './ui.svelte.ts';
import { ayat, explain } from './view.ts';

/** a tenth of a second from the microphone, and how far the sound is behind the clock */
interface Block {
	x: Float32Array<ArrayBuffer>;
	lag: number;
}
class Ear {
	/** wait: for permission, or the model */
	on = $state<'' | 'wait' | 'on'>('');
	/** how loud it is now, 0 to 1 */
	level = $state(0);
}
export const ear = new Ear();

const script = new Script(pageData, recitation, wait);
let aimed = 0; // only the text asked for last counts
let aiming = false; // the script has moved on and the listener has not been given its text yet
let textRound = 0;
let round = 0; // answers from before the follower was last pointed somewhere do not count
let go: object | null = null; // this time of listening; another one, or none, once it is over
let stop: (() => void) | null = null;
let last: Promise<unknown> = Promise.resolve(); // the end of the listening before this one
let lock: WakeLockSentinel | null = null;

let listener: Listener | null = null;
const loud = () => prefs.cues !== 'silent';
const pings = new Pings((cues) => loud() && play(cues));
const prompts = new Prompts();
let ended: AyahKey | null = null; // the reader has just come to the end of this ayah
let still = new Quiet();
let calm = false; // they are quiet now
let correcting = false;
/** Keeps what may be needed for a correction on these pages. */
const ahead = (p: number) => {
	if (prefs.cues === 'reciter') void keep(prefs.qari, ayatOf(p)[0]).catch(() => {});
};
/**
 * Has the qari say what was missed, once the reader has stopped at the end of an ayah and all of it has been judged. Whoever has
 * already gone on is told at the end of the next.
 */
async function prompt() {
	if (correcting || prefs.cues !== 'reciter' || !ended || aiming || !listener?.rested) return;
	const spans = prompts.take(ended, (k, w) => {
		const c = recitation.check(k, w);
		return !!c && !c.sound;
	});
	if (!spans.length) return;
	correcting = true;
	const mine = go;
	const at = ended;
	const here = () => go === mine && ended === at && !aiming;
	try {
		await wait(ringing() + 400); // the ping is over, and the quiet after it is theirs
		const how = await correct(spans, () => here() && calm && !!listener?.rested);
		if (how === 'later' && go === mine) prompts.giveBack(spans); // at the end of the next, then
		if (how !== 'told' || !here()) return;
		ended = null;
		const found = spans.map(({ k, from, to }): [number, number] => [
			script.find(k, from),
			script.find(k, to),
		]);
		listener?.recall(found.filter(([i]) => i >= 0));
	} finally {
		correcting = false;
	}
}
/** One of the sounds that say whether itqaan is listening. */
function say(cue: 'start' | 'stop') {
	if (loud()) play([cue]);
}
/** the script as it sounds */
const spokenText = (x: Text) =>
	voice(x.words, x.swaps, async (k, p) => (await pageData(p)).v[k].w.map((w) => w.t));

/** Makes the model ready before it is asked for, for a reader who has used it. */
export function ready() {
	if (canListen && prefs.listened) openModel(() => {}).catch((e) => console.warn('listen: model', e));
}

/** Points the follower at the first word still hidden, after a reveal or a hide. */
export function seek() {
	if (ear.on === 'on' && !aiming) listener?.seek(script.next(), ++round);
}
/** Gives the follower the text of the pages on screen. */
async function aim() {
	if (ear.on !== 'on') return;
	const x = await script.aim(open());
	if (!x) return;
	ended = null;
	ahead(open()[0]);
	const mine = ++aimed;
	aiming = true;
	const text = await spokenText(x);
	if (mine !== aimed) return;
	aiming = false;
	if (ear.on !== 'on') return;
	textRound = ++round;
	listener?.text(text, script.next(), round);
}
onRest(() => {
	if (ear.on === 'on' && !script.follows(open())) void aim().catch(lost);
});
/** The follower can no longer be given the text of the script: listening cannot go on. */
function lost(e: unknown) {
	console.warn('listen: pages', e);
	quiet();
	showTip(t().noEar, 4000);
}
recitation.onMove(seek);
recitation.onMove(() => {
	pings.forget();
	prompts.forget();
	ended = null;
	if (correcting) hush();
});

export async function listen() {
	if (ear.on) return;
	hush();
	const mine = {};
	go = mine;
	const over = () => go !== mine;
	ear.on = 'wait';
	hideTip();
	dismiss();
	const off = (why: string) => {
		if (over()) return;
		if (ear.on === 'wait') say('stop'); // or quiet() says it
		quiet();
		showTip(why, 4000);
	};
	const ctx = new AudioContext();
	void ctx.resume(); // inside the tap, or Safari keeps it asleep
	if (loud()) wake();
	if (prefs.cues === 'reciter') prime();
	still = new Quiet();
	calm = false;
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
		let early: Block[] | null = []; // what is said while the model loads is kept, then followed
		const mic = async () => {
			await ctx.audioWorklet.addModule(asset('listen/recorder.js'));
			if (over()) return;
			const node = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 0 });
			node.port.onmessage = ({ data }: MessageEvent<Block>) => {
				if (over()) return;
				const { x, lag } = data;
				const qari = overheard();
				if (qari) x.fill(0); // to the listener he is a pause
				let sum = 0;
				for (const v of x) sum += v * v;
				const rms = Math.sqrt(sum / x.length);
				ear.level = Math.max(ear.level * 0.7, Math.min(1, rms * 9));
				calm = still.hears(rms) && !qari;
				if (calm) {
					pings.quiet();
					void prompt();
				}
				if (early) early.push(data);
				else listener?.push(x, lag);
			};
			ctx.createMediaStreamSource(stream).connect(node);
		};
		const model = openModel((part) => {
			if (ear.on === 'wait' && !over() && part < 1) showTip(t().getting(Math.floor(part * 100)), 20000);
		});
		await Promise.all([mic(), model]);
		if (over()) return;
		ear.on = 'on';
		if (!prefs.listened) {
			prefs.listened = true;
			save();
		}
		await last; // the SDK has one take open at a time
		// before there is a listener: pointing it again after aim() would drop the take that holds what was said while loading
		recitation.restart();
		listener = new Listener({
			rate: ctx.sampleRate,
			open: () => openSession(ctx.sampleRate),
			judge: judgeTake,
			onHeard: (events, turn) => {
				if (turn !== round || aiming || ui.mode !== 'review') return;
				const last = events.at(-1);
				if (last) ended = script.ends(last.i);
				heard(events);
			},
			onJudged: (events, turn) => {
				if (turn === textRound && !aiming && ui.mode === 'review')
					heard(events.filter((e) => script.begun(e.i)));
			},
			onSounds: sounds,
			onLate: () => showTip(t().late, 5000),
			onError: (e) => {
				console.warn('listen:', e);
				off(t().noEar);
			},
		});
		await aim();
		if (over()) return;
		for (const { x, lag } of early.slice(-120)) listener.push(x, lag);
		early = null;
		say('start');
		showTip(t().listenTip, 4500);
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
		off(t().noEar);
	}
}
export function quiet() {
	if (!ear.on) return;
	if (ear.on === 'on') say('stop');
	hush();
	prompts.forget();
	ended = null;
	const done = listener;
	listener = null;
	if (done) last = done.stop().catch((e) => console.warn('listen: stop', e));
	void last.then(() => ear.on || rest());
	ear.on = '';
	ear.level = 0;
	go = null;
	stop?.();
	stop = null;
	lock?.release().catch(() => {});
	lock = null;
	hideTip();
}
/** Says that something may have been a slip. */
function mind(o: Slips) {
	if (o.slips) navigator.vibrate?.(12);
	explain(o.first);
	pings.right(o.right);
	for (const x of o.asked) pings.ask(x.about, x.words);
	if (ear.on) {
		for (const x of o.asked) prompts.ask(x.words);
		return;
	}
	pings.quiet(); // the last take, judged once listening is over
}
function heard(events: Event[]) {
	if (!events.length) return;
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
	const asked = aimed;
	let text: Awaited<ReturnType<typeof spokenText>>;
	try {
		text = await spokenText(x);
	} catch (e) {
		if (go === mine) lost(e); // the script has these pages and the listener would not
		return;
	}
	if (go !== mine || asked !== aimed) return;
	ahead(from.at(-1)! + 1);
	listener?.more(text); // even if the reader has turned by hand meanwhile: the script counts these words
	if (from.includes(prefs.page)) turn(1);
}
/** Letters and vowels that sounded otherwise, a moment after the ayah was recited. */
function sounds(xs: Sound[]) {
	if (ui.mode !== 'review') return;
	const by = Map.groupBy(xs, (x) => x.k);
	for (const [k, of] of by) {
		const o = recitation.doubted(
			k,
			of.map((x) => ({
				word: x.w,
				was: x.cls === 'cons_del' ? write(x.was.slice(0, 1)).replace('\u0652', '') : write(x.was),
				heard: x.cls === 'cons_del' ? '' : write(x.heard),
			})),
		);
		mind(o);
		if (o.slips && !ayat().includes(k)) showTip(t().soundAt(refOf(k)), 4000);
	}
}
