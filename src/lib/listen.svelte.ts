// Listening: words appear as they are recited, and once an ayah is over, what may have been a slip is pointed out. The model
// runs in this browser; Quran Lab gets only what a reader agrees to share with them, and anonymous counts.

import { type Event, Listener, type Sound } from '../listen/listener.ts';
import { canListen, judgeTake, openModel, openSession } from '../listen/model.svelte.ts';
import { rest } from './cues.ts';
import { ayatOf, pageData, pageOfAyah } from './data.ts';
import { wait } from './dom.ts';
import { ended, getReady, IDLE, Lit, letGo, noticesOf, say, shown, spokenText } from './hearing.ts';
import { by, refOf, t } from './i18n.ts';
import { dismiss } from './menu.svelte.ts';
import { Microphone } from './microphone.ts';
import { goPage, isNext, open } from './pager.ts';
import { repaint } from './paint.ts';
import { begin, end } from './pocket.ts';
import { prefs } from './prefs.svelte.ts';
import { correct, stop as hush, overheard } from './qari.svelte.ts';
import type { Span } from './qaris.ts';
import type { Recitation, Heard as Slips } from './recitation.ts';
import { reciting } from './reciting.ts';
import { keepAhead } from './recordings.ts';
import { Script } from './script.ts';
import { onRest, turn } from './turn.ts';
import { hideTip, showTip, ui } from './ui.svelte.ts';
import { ayat, explain } from './view.ts';

class Ear {
	/** wait: for permission, or the model */
	on = $state<'' | 'wait' | 'on'>('');
	/** how loud it is now, 0 to 1 */
	level = $state(0);
}
export const ear = new Ear();

let recited = 0; // when the last word was heard

let script = new Script(pageData, reciting.now, wait);
let aimed = 0; // only the text asked for last counts
let aiming = false; // the script has moved on and the listener has not been given its text yet
let textRound = 0;
let round = 0; // answers from before the follower was last pointed somewhere do not count
let go: object | null = null; // this time of listening; another one, or none, once it is over
let mic: Microphone | null = null;
const lit = new Lit();

let listener: Listener | null = null;
const notices = noticesOf({
	listener: () => (aiming ? null : listener),
	find: (k, w) => script.find(k, w),
	correct,
	sentBack: goBack,
});
/** Keeps what may be needed for a correction on these pages. */
const ahead = (p: number) => {
	if (prefs.cues === 'reciter') void keepAhead(prefs.qari, ayatOf(p)[0]);
};
/** Makes the model ready before it is asked for, for a reader who has used it. */
export function ready() {
	if (canListen && prefs.listened) openModel().catch((e) => console.warn('listen: model', e));
}

/** Points the follower at the first word still hidden, after a reveal or a hide. */
export function seek() {
	if (ear.on === 'on' && !aiming) listener?.seek(script.next(), ++round, from());
}
/** Where a reader who was sent back is to go on: if they do not, they are told again. Others may begin where they like. */
const from = () => (script.back() < 0 ? undefined : script.back());
/**
 * The reader passed over a part of the text: back to it, and they are followed from there. said: how it begins, if the qari has just
 * said that: they may say it too, or go on after it.
 */
function goBack(said?: Span) {
	const back = said ? { k: said.k, w: said.from } : reciting.now.passed();
	if (!back || ear.on !== 'on') return;
	if (said) reciting.now.uncover(said.k, said.from);
	const p = pageOfAyah(back.k);
	if (!open().includes(p))
		goPage(p); // once it is at rest the follower is given its text
	else if (!aiming) {
		const at = script.find(back.k, back.w);
		listener?.seek(at, ++round, said ? script.find(said.k, said.to) + 1 : at);
	}
	showTip(t().passedOver(refOf(back.k)), 6000);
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
	listener?.text(text, script.next(), round, from());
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
reciting.onMove(seek);
reciting.onMove(() => notices.moved());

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
	const source = new Microphone({
		deaf: overheard, // to the listener he is a pause
		hears(rms, qari) {
			ear.level = Math.max(ear.level * 0.7, Math.min(1, rms * 9));
			notices.hears(rms, qari);
		},
		/** The microphone was taken away while nobody looks, or came back. */
		line(what) {
			if (ear.on !== 'on') return;
			say(what === 'gone' ? 'stop' : 'start');
			if (what === 'gone') showTip(t().noMic, 20_000);
			else hideTip();
			seek(); // what was said meanwhile was not heard: that is no slip
		},
		lost: () => off(t().noMic),
		tick(now) {
			if (ear.on === 'on' && now - recited >= IDLE) off(t().idle);
		},
	});
	mic = source;
	notices.begin();
	const how = await getReady(source, {
		qari: prefs.cues === 'reciter',
		over,
		loading: () => showTip(t().loading, 60_000),
		allowed: () => begin(quiet),
	});
	if (how === 'over') return;
	if (how !== 'ready') return off(how === 'deaf' ? t().noMic : t().noEar);
	try {
		recited = performance.now();
		ear.on = 'on';
		ui.listening = true;
		void repaint(); // what was marked when listening last stopped waits again
		// before there is a listener: pointing it again after aim() would drop the take that holds what was said while loading
		const recitation = reciting.now;
		recitation.restart();
		script = new Script(pageData, recitation, wait);
		const followed: Followed = { recitation, script };
		listener = new Listener({
			rate: source.rate,
			open: () => openSession(source.rate),
			judge: judgeTake,
			onHeard: (events, turn) => {
				recited = performance.now();
				if (turn !== round || aiming) return;
				heard(followed, events);
			},
			onPlace: (i, turn) => {
				if (turn === round && !aiming && goesOn(followed)) notices.at(followed.script.ends(i));
			},
			onJudged: (events, turn) => {
				if (turn === textRound && !aiming) heard(followed, events.filter(followed.script.counts));
			},
			onSounds: (xs) => sounds(followed, xs),
			onLate: () => showTip(t().late, 5000),
			onError: (e) => {
				console.warn('listen:', e);
				off(t().noEar);
			},
		});
		await aim();
		if (over()) return;
		source.follow((x, lag) => listener?.push(x, lag));
		say('start');
		showTip(t().listenTip, 4500);
		keepLit();
	} catch (e) {
		console.warn('listen:', e);
		if (over()) return;
		off(t().noEar);
	}
}
/** Keeps the screen on while listening: again whenever the page is seen again. */
export function keepLit() {
	if (ear.on === 'on') lit.on();
}
export function quiet() {
	if (!ear.on) return;
	if (ear.on === 'on') say('stop');
	hush();
	notices.over();
	const done = listener;
	listener = null;
	const was = reciting.now;
	void (done ? letGo(done) : ended()).then(() => {
		if (!ear.on) rest();
		if (done && ui.mode === 'review') tellDoubts(was); // after Done they are listed
	});
	ear.on = '';
	ui.listening = false;
	void repaint();
	ear.level = 0;
	go = null;
	mic?.close();
	mic = null;
	end();
	lit.off();
	hideTip();
}
/** Says that something may have been a slip. */
function mind(o: Slips) {
	if (o.slips) navigator.vibrate?.(12);
	explain(o.first);
	notices.heard(o);
}
/** What a listening follows. Its last words are judged once it has stopped, and still count, though nothing more is shown of them. */
interface Followed {
	recitation: Recitation;
	script: Script;
}
/** Or the recitation is over, and this is what was still to be judged of it. */
const goesOn = (x: Followed) => x.recitation === reciting.now;
function heard(x: Followed, events: Event[]) {
	if (!events.length) return;
	const out = x.script.heard(events, ayat);
	if (!goesOn(x)) return;
	hideTip();
	mind(out);
	if (out.asked.some((x) => x.about === 'passed')) goBack();
	else if (out.turn) void onward(out.turn);
}
/** on the way to a page further off */
let leaving = false;
/** The page is recited: turn it, or go to the next one that is due. */
async function onward(when: 'soon' | 'now') {
	const from = open();
	const mine = go;
	if (when === 'soon' && reciting.route) {
		const next = reciting.after(from);
		if (next === null || !isNext(next)) {
			if (leaving) return;
			leaving = true;
			await wait(1500); // the reader has to look for the place, and the last words are still being judged
			leaving = false;
			if (go !== mine || !from.includes(prefs.page)) return;
			if (next)
				goPage(next); // once it is at rest the follower is given its text
			else showTip(t().plan.allSaid, 6000);
			return;
		}
	}
	const still = () => go === mine && from.includes(prefs.page) && script.back() < 0;
	const x = await script.onward(when, from, still);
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
/** Letters and vowels that sounded otherwise. They are often wrong, so nothing is said of them while the reader recites. */
function sounds(x: Followed, xs: Sound[]) {
	for (const [k, of] of Map.groupBy(xs, (s) => s.k))
		x.recitation.doubted(
			k,
			of.map((s) => ({ word: s.w, ...shown(s) })),
		);
}
/** how many ayat are named at once */
const NAMED = 3;
/** Listening is over, and its last words are judged: in which ayat a letter or a vowel is to be looked at. */
export function tellDoubts(r: Recitation) {
	const ks = [...new Set(r.doubts().map((x) => x.k))];
	if (!ks.length || ear.on || ui.tip) return;
	const more = ks.length > NAMED ? '…' : '';
	showTip(t().soundAt(ks.slice(0, NAMED).map(refOf).join(by('، ', ', '))) + more, 8000);
}
