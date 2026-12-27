// Listening: words appear as they are recited, and once an ayah is over, what may have been a slip is pointed out. The model
// runs in this browser; Quran Lab gets only what a reader agrees to share with them, and anonymous counts.

import { type Event, Listener, type Sound } from '../listen/listener.ts';
import { canListen, judgeTake, openModel, openSession, voice, write } from '../listen/model.svelte.ts';
import { type Marked, written } from '../listen/written.ts';
import { beat } from './beat.ts';
import { play, rest, ringing, wake } from './cues.ts';
import { asset, ayatOf, pageData } from './data.ts';
import { wait } from './dom.ts';
import { refOf, t } from './i18n.ts';
import { dismiss } from './menu.svelte.ts';
import { Notices } from './notices.ts';
import { open } from './pager.ts';
import { begin, end, inPocket, Lifeline } from './pocket.ts';
import { prefs, save } from './prefs.svelte.ts';
import { correct, stop as hush, overheard, prime, silence } from './qari.svelte.ts';
import { recitation, type Heard as Slips } from './recitation.ts';
import { keepAhead } from './recordings.ts';
import { Script, type Text } from './script.ts';
import { onRest, turn } from './turn.ts';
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

const IDLE = 5 * 60_000; // ms with no word of the text heard, after which listening ends: a forgotten phone would run itself flat
let recited = 0; // when the last word was heard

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
const notices = new Notices({
	wants: () => prefs.cues,
	ping: play,
	afterPings: (ms) => wait(ringing() + ms),
	correct,
	silence,
	rested: () => !aiming && !!listener?.rested,
	inQuestion(k, w) {
		const c = recitation.check(k, w);
		return !!c && !c.sound;
	},
	corrected(spans) {
		const found = spans.map(({ k, from, to }): [number, number] => [
			script.find(k, from),
			script.find(k, to),
		]);
		listener?.recall(found.filter(([i]) => i >= 0));
	},
});
/** Keeps what may be needed for a correction on these pages. */
const ahead = (p: number) => {
	if (prefs.cues === 'reciter') void keepAhead(prefs.qari, ayatOf(p)[0]);
};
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
	notices.at(null);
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
recitation.onMove(() => notices.moved());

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
		showTip(why, why === t().idle ? 20_000 : 4000);
	};
	const ctx = new AudioContext();
	void ctx.resume(); // inside the tap, or Safari keeps it asleep
	if (loud()) wake();
	if (prefs.cues === 'reciter') prime();
	notices.begin();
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
	begin(quiet);
	let line = new Lifeline(performance.now());
	/** The microphone was taken away while nobody looks, or came back. */
	const told = (what: 'gone' | 'back' | null) => {
		if (!what || over() || ear.on !== 'on') return;
		say(what === 'gone' ? 'stop' : 'start');
		if (what === 'gone') showTip(t().noMic, 20_000);
		else hideTip();
		seek(); // what was said meanwhile was not heard: that is no slip
	};
	const watch = setInterval(() => {
		const now = performance.now();
		if (ear.on === 'on' && now - recited >= IDLE) off(t().idle);
		else if (inPocket()) told(line.still(now));
	}, 1000);
	stop = () => {
		clearInterval(watch);
		letGo();
	};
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
				if (inPocket()) told(line.hears(!x.some(Boolean), x.length / ctx.sampleRate, performance.now()));
				beat();
				const qari = overheard();
				if (qari) x.fill(0); // to the listener he is a pause
				let sum = 0;
				for (const v of x) sum += v * v;
				const rms = Math.sqrt(sum / x.length);
				ear.level = Math.max(ear.level * 0.7, Math.min(1, rms * 9));
				notices.hears(rms, qari);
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
		recited = performance.now();
		ear.on = 'on';
		line = new Lifeline(performance.now()); // what happened before is not told of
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
				recited = performance.now();
				if (turn !== round || aiming || ui.mode !== 'review') return;
				const last = events.at(-1);
				if (last) notices.at(script.ends(last.i));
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
		keepLit();
	} catch (e) {
		console.warn('listen:', e);
		if (over()) return;
		off(t().noEar);
	}
}
/** Keeps the screen on while listening. The browser lets go of it whenever the page is hidden. */
export function keepLit() {
	const mine = go;
	if (ear.on !== 'on') return;
	navigator.wakeLock
		?.request('screen')
		.then((l) => {
			if (go !== mine) return void l.release();
			void lock?.release().catch(() => {});
			lock = l;
		})
		.catch(() => {});
}
export function quiet() {
	if (!ear.on) return;
	if (ear.on === 'on') say('stop');
	hush();
	notices.over();
	const done = listener;
	listener = null;
	if (done) last = done.stop().catch((e) => console.warn('listen: stop', e));
	void last.then(() => ear.on || rest());
	ear.on = '';
	ear.level = 0;
	go = null;
	stop?.();
	stop = null;
	end();
	lock?.release().catch(() => {});
	lock = null;
	hideTip();
}
/** Says that something may have been a slip. */
function mind(o: Slips) {
	if (o.slips) navigator.vibrate?.(12);
	explain(o.first);
	notices.heard(o);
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
/** What sounded otherwise in its word as the page writes it, or by itself where it cannot be placed there. */
function shown(x: Sound): { was: Marked; heard: Marked | null } {
	const gone = x.cls === 'cons_del';
	const alone = (text: string): Marked => ['', text, ''];
	return (
		written(x.t, x.units, x.at, gone ? [] : x.heard) ?? {
			was: alone(gone ? write(x.was.slice(0, 1)).replace('\u0652', '') : write(x.was)),
			heard: gone ? null : alone(write(x.heard)),
		}
	);
}
/** Letters and vowels that sounded otherwise, a moment after the ayah was recited. */
function sounds(xs: Sound[]) {
	if (ui.mode !== 'review') return;
	const by = Map.groupBy(xs, (x) => x.k);
	for (const [k, of] of by) {
		const o = recitation.doubted(
			k,
			of.map((x) => ({ word: x.w, ...shown(x) })),
		);
		mind(o);
		if (o.slips && !ayat().includes(k)) showTip(t().soundAt(refOf(k)), 4000);
	}
}
