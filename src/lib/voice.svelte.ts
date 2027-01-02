// Voice mode: Listen, Hear me recite, and Ask me without the page. The setup, the phases of a sitting and what each control does.
// What a stretch asks of the reader is in sitting.ts, the qari's playing in recital.ts, the microphone in microphone.ts.
import { Listener } from '../listen/listener.ts';
import { canListen, judgeTake, openSession } from '../listen/model.svelte.ts';
import { appUpdate } from './app-update.svelte.ts';
import { clearControls, showControls } from './controls.ts';
import { play, rest } from './cues.ts';
import { mushafIndex, pageData, pageOfAyah } from './data.ts';
import { wait } from './dom.ts';
import { ended, getReady, IDLE, Lit, letGo, loud, noticesOf, say, shown, spokenText } from './hearing.ts';
import { layVoice, liftVoice } from './home.ts';
import { num, refOf, t } from './i18n.ts';
import { ready, quiet as stopMurajaah } from './listen.svelte.ts';
import { dismiss } from './menu.svelte.ts';
import { Microphone } from './microphone.ts';
import { fill, goPage, redraw } from './pager.ts';
import { repaint } from './paint.ts';
import {
	beginListen,
	beginVoice,
	cutsListen,
	end as endPocket,
	type PocketAction,
	pause as pausePocket,
} from './pocket.ts';
import { prefs, type Speed, save, type VoiceAct } from './prefs.svelte.ts';
import {
	correct,
	overheard,
	pace,
	playVoiceSegment,
	silence as silenceQari,
	stop as stopQari,
} from './qari.svelte.ts';
import type { Qari, Span } from './qaris.ts';
import {
	ayahCount,
	ayatIn,
	drawQuestions,
	normalizeRange,
	type QuestionBounds,
	switchUnit,
} from './range.ts';
import { Recital } from './recital.ts';
import type { Heard, PossibleSlip, Spot } from './recitation.ts';
import { reciting } from './reciting.ts';
import { keepAhead } from './recordings.ts';
import { type EndList, type OpenSlip, Sitting } from './sitting.ts';
import { getting } from './surahs.svelte.ts';
import { close as closeNotes } from './surface.ts';
import type { AyahKey, LenUnit, Range, Unit } from './types.ts';
import { hideTip, showTip, ui } from './ui.svelte.ts';
import { explain, point } from './view.ts';

export type Phase = 'setup' | 'on' | 'paused' | 'done';
export type VoiceTone =
	'loading' | 'you' | 'quiet' | 'repeats' | 'asks' | 'corrects' | 'helps' | 'lost' | 'between';

const BETWEEN = 3000; // ms from the last take of a question to the next opening
const WAITS = 4000; // ms: where noise hides that the reader is quiet, they are sent back to the top of the page after this

/** The two keys of each activity: what they are called, their pictures, and what they do. */
const KEYS = {
	listen: [
		{ label: 'prev', icon: 'before', press: (v: VoiceMode) => v.skip(-1) },
		{ label: 'next', icon: 'after', press: (v: VoiceMode) => v.skip(1) },
	],
	drill: [
		{ label: 'back', icon: 'back', press: (v: VoiceMode) => v.back() },
		{ label: 'help', icon: 'help', press: (v: VoiceMode) => void v.prompt() },
	],
	ask: [
		{ label: 'again', icon: 'again', press: (v: VoiceMode) => v.again() },
		{ label: 'help', icon: 'help', press: (v: VoiceMode) => void v.prompt() },
	],
} as const;

class VoiceMode {
	open = $state(false);
	/** Visiting the mushaf from the end list to look at a possible slip. */
	get inspecting() {
		return ui.inspecting;
	}
	covering = $derived(this.open && !ui.inspecting);

	act = $state<VoiceAct>('listen');
	phase = $state<Phase>('setup');
	tone = $state<VoiceTone>('quiet');

	range = $state<Range>({ unit: 'juz', from: 1, to: 1, a0: 1, a1: 1 });
	/** The stretch as the reader chose it: another unit may only name it roughly, and then this one still can be gone back to. */
	#chosen: Range = { unit: 'juz', from: 1, to: 1, a0: 1, a1: 1 };
	count = $state(5);
	len = $state(5);
	lenUnit = $state<LenUnit>('ayah');

	/** Index within `ayat` of the ayah currently being recited or played. */
	n = $state(0);
	/** Next word expected in that ayah. */
	#w = 0;
	questions = $state<QuestionBounds[]>([]);
	q = $state(0);
	slips = $state.raw<OpenSlip[]>([]);
	/** letters and vowels to look at: listed once the sitting is over, and not before */
	doubts = $state.raw<OpenSlip[]>([]);
	/** the end list is that of a recitation in murājaʿah, and not of a sitting */
	#murajaah = $state.raw<EndList | null>(null);
	get ofMurajaah() {
		return !!this.#murajaah;
	}
	/** the page being recited will be recited again */
	willRepeat = $state(false);

	ayat = $derived.by(() => (this.open ? ayatIn(this.range) : []));
	k = $derived<AyahKey>(this.ayat[this.n] ?? '1:1');
	stretch = $derived<QuestionBounds>(this.questions[this.q] ?? { from: 0, to: this.ayat.length - 1 });
	left = $derived(Math.max(1, this.stretch.to - this.n + 1));
	pagesLeft = $derived.by(() => {
		const end = this.ayat[this.stretch.to];
		return end ? Math.max(1, pageOfAyah(end) - pageOfAyah(this.k) + 1) : 1;
	});
	keys = $derived(KEYS[this.act]);

	#returnPage = 1;
	/** over a range that is due: what the reader chose for themselves is left as it was */
	#lent = false;
	/** goes up whenever the sitting takes another turn: what was under way before then goes no further */
	#step = 0;
	#sitting = new Sitting(pageData, reciting.now);
	#mic: Microphone | null = null;
	/** the model is loaded, and a stretch can be followed */
	#ready = false;
	#listener: Listener | null = null;
	/** Whose words are shown and told of. What a listener that was let go still judges counts for its sitting even when this is another. */
	#heeded: object | null = null;
	#turn = 0;
	/** the last take of this stretch has been judged */
	#complete = false;
	/** the reader may recite: in Ask me, once the qari has said the opening */
	#opened = false;
	/** the sitting is ending, and its last take is being judged */
	#ending = false;
	#recitedAt = 0;
	/** when the end of a page that is to be recited again was reached: the reader goes back once they are quiet */
	#overAt: number | null = null;
	/** how often the reader has been prompted: only the latest prompt says when it is their turn again */
	#prompts = 0;
	#lit = new Lit();
	#recital = new Recital({
		at: (n) => {
			this.n = n;
			this.#sync();
		},
		paused: () => {
			this.phase = 'paused';
			this.#sync();
		},
		over: () => this.stopToSetup(),
	});
	#notices = noticesOf({
		listener: () => this.#listener,
		find: (k, w) => this.#sitting.find(k, w),
		correct: async (spans, ready) => {
			const how = await correct(spans, () => {
				const ok = ready();
				if (ok) this.tone = 'corrects';
				return ok;
			});
			if (this.tone === 'corrects') this.tone = 'you';
			return how;
		},
		sentBack: (said) => this.#goBack(said),
	});

	constructor() {
		reciting.onChange(() => {
			if (this.open) this.#look();
		});
	}

	#look() {
		const from = this.#murajaah ?? this.#sitting;
		this.slips = from.openSlips();
		this.doubts = from.doubts();
	}

	// ---------------------------------------------------------------- opening and leaving
	/** Opens Voice mode from the mushaf strip, or over a range that is due, to recite it. */
	enter(due?: Range) {
		closeNotes();
		dismiss();
		hideTip();
		stopMurajaah();
		stopQari();
		ui.strip = false;
		this.#returnPage = prefs.page;
		if (ui.mode !== 'read') {
			ui.mode = 'read';
			reciting.end();
			redraw();
		}
		const saved = prefs.voice;
		const juz = mushafIndex().pages[prefs.page - 1].juz;
		this.#lent = !!due;
		this.act = due ? 'drill' : saved && canListen ? saved.act : 'listen';
		this.#choose(due ?? saved ?? { unit: 'juz', from: juz, to: juz, a0: 1, a1: 1 });
		this.count = saved?.count ?? 5;
		this.len = saved?.len ?? 5;
		this.lenUnit = saved?.lenUnit ?? 'ayah';
		this.#reset();
		this.phase = 'setup';
		ui.inspecting = false;
		this.open = true;
		layVoice();
		this.#prepare();
	}
	/** Done in murājaʿah: what is to be looked at is listed as at the end of a sitting. The recitation is over once this is closed. */
	lookBack(list: EndList, toPlan: boolean) {
		hideTip();
		this.#returnPage = prefs.page;
		this.#lent = toPlan;
		this.act = 'drill';
		this.#reset();
		this.#murajaah = list;
		this.#look();
		this.phase = 'done';
		ui.inspecting = false;
		this.open = true;
		layVoice();
	}
	/** Has the model loaded before Start is tapped, for a reader who has used it. */
	#prepare() {
		if (this.act !== 'listen') ready();
	}
	#reset() {
		this.tone = 'quiet';
		this.questions = [];
		this.q = this.n = this.#w = 0;
		this.slips = [];
		this.doubts = [];
		this.#murajaah = null;
		this.willRepeat = false;
		this.#overAt = null;
	}
	/** Whatever is going on ends here. What was said last is still judged, and counts, but nothing is told of it. */
	#drop() {
		this.#step++;
		this.#ending = false;
		this.#heeded = null;
		this.#recital.drop();
		this.#notices.moved();
		void this.#hush();
		stopQari();
		endPocket();
		clearControls();
	}
	/**
	 * Voice mode is left at once, for home or another mode of the mushaf. The sitting is over, and its pages count. ask: whether the
	 * reader is asked how it went.
	 */
	abandon(ask = false) {
		if (!this.open) return;
		this.#drop();
		this.open = false;
		ui.inspecting = false;
		this.phase = 'setup';
		liftVoice();
		reciting.end(ask ? { back: this.#lent, free: () => false } : undefined);
	}
	#closeToMushaf() {
		this.abandon(true);
		point(null);
		ui.mode = 'read';
		goPage(this.#returnPage);
		redraw();
	}
	/** Stop during Listen, and "change" on the end list: back to the setup sentence. */
	stopToSetup() {
		this.#drop();
		this.#reset();
		this.phase = 'setup';
	}

	// ---------------------------------------------------------------- setup
	#save() {
		if (this.#lent) return;
		prefs.voice = { act: this.act, ...this.range, count: this.count, len: this.len, lenUnit: this.lenUnit };
		save();
	}
	#choose(range: Range) {
		this.range = this.#chosen = normalizeRange({
			unit: range.unit,
			from: range.from,
			to: range.to,
			a0: range.a0,
			a1: range.a1,
		});
		this.n = 0;
	}
	setAct(act: VoiceAct) {
		this.act = canListen ? act : 'listen';
		this.#save();
		this.#prepare();
	}
	/** Names the chosen stretch by another unit. */
	useUnit(unit: Unit) {
		this.range = unit === this.#chosen.unit ? this.#chosen : switchUnit(this.#chosen, unit);
		this.n = 0;
		this.#save();
	}
	/** Chooses one end. The other goes along when it would be on the wrong side. */
	pickEnd(side: 'from' | 'to' | 'a0' | 'a1', n: number) {
		const r = { ...this.range, [side]: n };
		if (side === 'from') {
			r.a0 = 1;
			if (n > r.to) {
				r.to = n;
				if (r.unit === 'sura') r.a1 = ayahCount(n);
			}
		} else if (side === 'to') {
			r.from = Math.min(n, r.from);
			if (r.unit === 'sura') r.a1 = ayahCount(n);
		}
		this.#choose(r);
		this.#save();
	}
	setCount(n: number) {
		this.count = n;
		this.#save();
	}
	setLength(len: number, lenUnit: LenUnit) {
		this.len = len;
		this.lenUnit = lenUnit;
		this.#save();
	}
	setQari(q: Qari) {
		prefs.qari = q;
		save();
	}
	setSpeed(x: Speed) {
		prefs.speed = x;
		save();
		pace();
	}

	// ---------------------------------------------------------------- a sitting begins, pauses and ends
	start() {
		if (!this.ayat.length || (this.act !== 'listen' && !canListen)) return;
		layVoice();
		stopMurajaah();
		stopQari();
		hideTip();
		this.#save();
		this.#step++;
		this.#recital.drop();
		this.#reset();
		this.phase = 'on';
		if (this.act === 'listen') {
			this.#playOn(0);
			if (appUpdate.due && cutsListen() && !prefs.toldLocked) {
				prefs.toldLocked = true;
				save();
				showTip(t().appLocked, 8000);
			}
			return;
		}
		this.#sitting = new Sitting(pageData, reciting.begin());
		this.#sitting.repeats = this.act === 'drill' && prefs.repeat;
		this.#complete = false;
		this.#opened = this.act === 'drill';
		if (this.act === 'ask') {
			this.questions = drawQuestions(this.ayat, this.count, this.len, this.lenUnit);
			this.n = this.stretch.from;
		}
		void this.#listen(false);
	}
	/** Listen, from ayah n on, also once the phone is locked. */
	#playOn(n: number) {
		beginListen((action) => this.#press(action));
		void this.#recital.play(this.ayat, n);
	}
	/** Whole-screen tap: pause or resume. */
	toggle() {
		if (this.phase === 'on') void this.pause();
		else this.resume();
	}
	async pause() {
		if (this.phase !== 'on' || this.#ending) return;
		this.phase = 'paused';
		if (this.act === 'listen') {
			this.#recital.pause();
			this.#sync();
			return;
		}
		const step = ++this.#step;
		const judged = this.#hush();
		say('stop');
		pausePocket();
		this.#sync();
		await judged;
		// the last word had been said, and it was only still being judged
		if (step === this.#step && this.#complete && this.#lastStretch) await this.#end('done');
	}
	resume() {
		if (this.phase !== 'paused' || this.#ending) return;
		this.phase = 'on';
		if (this.act === 'listen') this.#playOn(this.n);
		else {
			this.tone = 'quiet';
			void this.#listen(true);
		}
	}
	/** Hold to finish, or Stop on the lock screen: judges the take still open, then the end list. Listen has none. */
	async finish() {
		if (this.act === 'listen') this.stopToSetup();
		else if (this.phase === 'on' || this.phase === 'paused') await this.#end('done');
	}
	/** Close: judges the take still open, then the end list if anything was recited, and otherwise the mushaf. */
	async leave() {
		const reciting = this.act !== 'listen' && (this.phase === 'on' || this.phase === 'paused');
		if (reciting) await this.#end('mushaf');
		else this.#closeToMushaf();
	}
	/** Back was pressed: one step out, from the mushaf to the end list, and from Voice mode as Close does. */
	stepOut() {
		if (ui.inspecting) this.doneInspecting();
		else void this.leave();
	}
	/** The page is hidden, and this browser does not listen then: Listen goes on. */
	onHidden() {
		if (this.open && this.act !== 'listen') void this.pause();
	}
	/** It is seen again. */
	onSeen() {
		if (this.#mic) this.#lit.on();
	}

	/** Ends a sitting once its open take has been judged. empty: where to go if nothing was recited. why: what to say about it. */
	async #end(empty: 'done' | 'setup' | 'mushaf', why = '') {
		if (this.#ending) return;
		this.#ending = true;
		const step = ++this.#step;
		const judged = this.#hush();
		if (this.phase === 'on') say('stop');
		endPocket();
		await judged;
		if (step !== this.#step) return; // another mode has taken over
		this.#ending = false;
		clearControls();
		const to = this.#sitting.heardAny ? 'done' : empty;
		if (to === 'mushaf') this.#closeToMushaf();
		else {
			this.#look();
			this.phase = to;
			this.tone = 'quiet';
			rest();
		}
		if (why) showTip(why, 20_000);
	}
	/** Puts the microphone down. Settles once all that was said has been judged. */
	#hush(): Promise<unknown> {
		if (this.act !== 'listen') silenceQari();
		this.#notices.over();
		const judged = this.#letGo();
		this.#mic?.close();
		this.#mic = null;
		this.#ready = false;
		this.#lit.off();
		void judged.then(() => this.phase !== 'on' && rest());
		return judged;
	}
	#letGo(): Promise<unknown> {
		const l = this.#listener;
		this.#listener = null;
		return l ? letGo(l) : ended();
	}

	// ---------------------------------------------------------------- listening to the reader
	get #lastStretch() {
		return this.act === 'drill' || this.q + 1 >= this.questions.length;
	}
	/** Takes up the microphone, inside the tap. */
	async #listen(resuming: boolean) {
		const mic = new Microphone({
			deaf: () => overheard() || !this.#opened,
			hears: (rms, deaf) => {
				this.#notices.hears(rms, deaf);
				this.#repeatOnceQuiet(deaf);
			},
			line: (what) => what === 'gone' && this.#lost(),
			lost: () => this.#lost(),
			tick: (now) => {
				if (now - this.#recitedAt >= IDLE) void this.#end('setup', t().idle);
			},
		});
		this.#mic = mic;
		const over = () => this.#mic !== mic;
		this.#recitedAt = performance.now();
		this.#notices.begin();
		this.#sync();
		const how = await getReady(mic, {
			qari: true,
			over,
			loading: () => {
				hideTip(); // the status says it
				this.tone = 'loading';
				this.#sync();
			},
			allowed: () => {
				beginVoice((action) => this.#press(action));
				this.#sync();
			},
		});
		if (how === 'over') return;
		if (how === 'deaf') return this.#lost();
		if (how === 'failed') return void this.#end('setup', t().noEar);
		hideTip();
		this.#recitedAt = performance.now();
		this.#lit.on();
		this.#ready = true;
		if (resuming && this.#complete) this.#goOn();
		else void this.#follow(resuming && this.#opened ? { k: this.k, w: this.#w } : undefined);
	}
	#lost() {
		this.tone = 'lost';
		void this.#end('mushaf', t().noMic);
	}
	/** Follows the stretch from its start, after its opening in Ask me, or goes on from a place in it. */
	async #follow(at?: Spot) {
		const step = ++this.#step;
		const over = () => step !== this.#step;
		const ask = this.act === 'ask';
		this.#complete = false;
		if (!at) {
			this.#opened = !ask;
			this.n = this.stretch.from;
			this.#w = 0;
		}
		try {
			await this.#letGo();
			if (over()) return;
			const ayat = this.ayat.slice(this.stretch.from, this.stretch.to + 1);
			const aimed = await this.#sitting.aim(ayat, { ask, at });
			if (!aimed || over()) return;
			const spoken = spokenText(aimed.text);
			spoken.catch(() => {}); // it is waited for below
			if (!this.#opened && aimed.opening) {
				this.tone = 'asks';
				this.#sync();
				const how = await playVoiceSegment(aimed.opening, true);
				if (over()) return;
				if (how !== 'done') return void this.#end('setup');
				if (aimed.doneImmediately) return void this.#stretchOver();
				this.#recitedAt = performance.now();
				this.#mic?.keep();
				this.#opened = true;
			}
			const text = await spoken;
			if (over()) return;
			const l = this.#hear(this.#mic!);
			l.text(text, aimed.pos, ++this.#turn, aimed.pos);
			this.#mic!.follow((x, lag) => this.#listener?.push(x, lag));
			if (prefs.cues === 'reciter') void keepAhead(prefs.qari, this.k);
			if (this.tone !== 'you') say('start'); // not after Back: listening went on
			this.tone = 'you';
			this.#place();
		} catch (e) {
			console.warn('voice: stretch', e);
			if (!over()) void this.#end('setup', t().noEar);
		}
	}
	#hear({ rate }: Microphone): Listener {
		const sitting = this.#sitting;
		const heeded = {};
		this.#heeded = heeded;
		const counts = () => this.#heeded === heeded;
		const mind = (o: Heard) => {
			if (o.slips) navigator.vibrate?.(12);
			explain(o.first);
			this.#notices.heard(o);
		};
		const l: Listener = new Listener({
			rate,
			open: () => openSession(rate),
			judge: judgeTake,
			onHeard: (events, turn) => {
				this.#recitedAt = performance.now();
				if (turn !== this.#turn) return;
				const out = sitting.heard(events);
				if (!counts()) return;
				mind(out);
				if (this.#listener !== l) return;
				if (this.tone === 'quiet' || this.tone === 'repeats') this.tone = 'you';
				this.#place();
				if (out.needMore) void this.#readOn(l);
			},
			onPlace: (i, turn) => {
				if (turn === this.#turn && counts()) this.#notices.at(sitting.ends(i));
			},
			onJudged: (events) => {
				const out = sitting.judged(events);
				if (!counts()) return;
				mind(out);
				if (!out.asked.some((x) => x.about === 'passed')) return;
				if (this.#listener === l && !loud()) play(['passed']); // also when sounds are off, as in #repeatOnceQuiet
				this.#goBack();
			},
			onSounds: (xs) => sitting.sounds(xs.map((x) => ({ k: x.k, w: x.w, ...shown(x) }))),
			onSettled: (turn, reached) => {
				if (!counts() || turn !== this.#turn) return;
				if (this.#sitting.repeatsAfter(reached)) {
					this.#overAt ??= performance.now();
					return;
				}
				if (!this.#sitting.finishedBy(reached)) return;
				this.#complete = true;
				if (this.#listener === l) void this.#stretchOver();
			},
			onLate: () => showTip(t().late, 5000),
			onError: (e) => {
				console.warn('voice: listen', e);
				if (this.#listener === l) void this.#end('setup', t().noEar);
			},
		});
		this.#listener = l;
		return l;
	}
	/** The reader passed over a part of the stretch: they are followed from there again. said: how it begins, if the qari has said that. */
	#goBack(said?: Span) {
		const { at, from } = this.#sitting.sendBack(said);
		if (at < 0) return;
		this.#overAt = null;
		this.#listener?.seek(at, ++this.#turn, from);
		this.#place();
	}
	/** The page was recited to its end with a prompt: back to its top, without speaking over the reader. */
	#repeatOnceQuiet(deaf: boolean) {
		if (this.#overAt === null || !this.#listener || deaf) return;
		if (!this.#notices.calm && performance.now() - this.#overAt < WAITS) return;
		this.#interrupt();
		this.#overAt = null;
		play(['again']); // also when sounds are off: whoever is not looking would recite on, and not be followed
		navigator.vibrate?.([60, 80, 60]);
		this.tone = 'repeats';
		const top = this.#sitting.repeat();
		this.#listener.seek(top, ++this.#turn, top);
		this.willRepeat = false;
		this.#place();
	}
	/** Shows where the reader is. */
	#place() {
		const { ayahIndex, w } = this.#sitting.place;
		this.n = this.stretch.from + ayahIndex;
		this.#w = w;
		this.#sync();
	}
	/** Gives the follower the next page of the stretch. */
	async #readOn(l: Listener) {
		try {
			const more = await this.#sitting.more();
			if (more) l.more(await spokenText(more));
		} catch (e) {
			console.warn('voice: next page', e);
			if (this.#listener === l) void this.#end('setup', t().noEar); // the end could never be reached
		}
	}
	/** The last take of a stretch has been judged. */
	async #stretchOver() {
		const step = ++this.#step;
		this.#complete = true;
		await this.#notices.last();
		if (step !== this.#step) return;
		if (this.#lastStretch) return this.#end('done');
		this.#opened = false;
		await this.#letGo();
		if (step !== this.#step) return;
		this.tone = 'between';
		this.#sync();
		await wait(BETWEEN);
		if (step === this.#step) this.#goOn();
	}
	/** To the next question, or the end. */
	#goOn() {
		if (this.#lastStretch) return void this.#end('done');
		this.q++;
		void this.#follow();
	}

	// ---------------------------------------------------------------- controls
	/** Listen: to an ayah beside this one, inside the range. */
	skip(by: number) {
		if (this.phase !== 'on' && this.phase !== 'paused') return;
		this.n = Math.max(0, Math.min(this.ayat.length - 1, this.n + by));
		this.#recital.drop();
		if (this.phase === 'on') void this.#recital.play(this.ayat, this.n);
		else {
			silenceQari();
			this.#sync();
		}
	}
	/** What the qari or the reader was saying is broken off by hand. */
	#interrupt() {
		silenceQari();
		this.#notices.moved();
	}
	back() {
		if (!this.#listener) return;
		this.#step++; // also if the stretch was over, and the qari was saying what was missed
		this.#complete = false;
		this.#interrupt();
		this.tone = 'you';
		const { k, w, pos } = this.#sitting.back();
		this.willRepeat = this.#sitting.willRepeat;
		this.#overAt = null;
		if (pos === null) return void this.#follow({ k, w });
		this.#listener.seek(pos, ++this.#turn, pos);
		this.#place();
	}
	again() {
		if (!this.#ready) return;
		this.#interrupt();
		this.#sitting.restart();
		void this.#follow();
	}
	/** Judges the take still open, then goes to the next question. */
	async nextQuestion() {
		if (this.#ending) return;
		if (this.phase === 'paused') {
			if (this.#lastStretch) return this.#end('done');
			this.#step++;
			this.q++;
			this.n = this.stretch.from;
			this.#opened = this.#complete = false;
			this.phase = 'on';
			this.tone = 'quiet';
			return this.#listen(false);
		}
		if (!this.#ready) return;
		const step = ++this.#step;
		this.#interrupt();
		this.#opened = false;
		await this.#letGo();
		if (step === this.#step) this.#goOn();
	}
	async prompt() {
		if (!this.#listener) return;
		if (this.#overAt !== null) return;
		const span = this.#sitting.prompt();
		if (!span) return;
		this.willRepeat = this.#sitting.willRepeat;
		const step = this.#step;
		const mine = ++this.#prompts;
		this.tone = 'helps';
		this.#sync();
		const how = await playVoiceSegment(span);
		if (step !== this.#step) return;
		if (how === 'error') return this.#end('setup');
		// broken off by the reader, and what they did says how things stand; or by a call, and it is their turn again
		if (how !== 'done' && (mine !== this.#prompts || this.tone !== 'helps')) return;
		if (how === 'done') this.#listener?.recall([span.script]);
		this.tone = 'you';
		this.#sync();
	}
	#press(action: PocketAction) {
		if (this.phase !== 'on' && this.phase !== 'paused') return;
		if (action === 'toggle') this.toggle();
		else if (action === 'stop') void this.finish();
		else this.keys[action === 'prev' ? 0 : 1].press(this);
	}

	statusText(): string {
		const { vm } = t();
		if (this.phase === 'paused') return vm.paused;
		if (this.phase === 'done') return vm.over;
		if (this.act !== 'listen') return vm.status[this.tone];
		return getting.part === null ? vm.reciting : `${vm.status.loading} ${num(getting.part)}%`;
	}
	#sync() {
		const { vm, done } = t();
		const [prev, next] = this.keys;
		const paused = this.phase === 'paused';
		showControls({
			title: refOf(this.k),
			status: this.statusText(),
			act: vm.acts[this.act],
			paused,
			labels: {
				prev: vm[prev.label],
				next: vm[next.label],
				toggle: paused ? vm.resume : vm.pause,
				stop: this.act === 'listen' ? vm.stopListen : done,
			},
			press: (action) => this.#press(action),
		});
	}

	// ---------------------------------------------------------------- from the end list to the mushaf and back
	async inspect({ k, from, to }: PossibleSlip) {
		layVoice();
		ui.inspecting = true;
		const p = pageOfAyah(k);
		goPage(p);
		await fill(p);
		if (!ui.inspecting) return;
		point({ k, from, to: to + 1 });
		void repaint();
	}
	doneInspecting() {
		if (!ui.inspecting) return;
		dismiss();
		closeNotes();
		stopQari();
		point(null);
		ui.inspecting = false;
	}
}

export const voice = new VoiceMode();
