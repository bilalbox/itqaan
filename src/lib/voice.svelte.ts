// Voice mode: Listen, Hear me recite, and Ask me without the page. Wires VoiceSession, Listener, Notices, qari playback,
// Android pocket controls, MediaSession, and slip review on the mushaf.
import { Listener, type Sound } from '../listen/listener.ts';
import {
	canListen,
	judgeTake,
	openModel,
	openSession,
	voice as spokenVoice,
	write,
} from '../listen/model.svelte.ts';
import { type Marked, written } from '../listen/written.ts';
import { beat } from './beat.ts';
import { play as playCue, rest as restCues, ringing, wake } from './cues.ts';
import { asset, mushafIndex, pageData, pageOfAyah } from './data.ts';
import { wait } from './dom.ts';
import { refOf, t } from './i18n.ts';
import { quiet as stopMurajaah } from './listen.svelte.ts';
import { dismiss } from './menu.svelte.ts';
import { Notices } from './notices.ts';
import { fill, goPage, redraw } from './pager.ts';
import { repaint } from './paint.ts';
import {
	beginVoice,
	end as endPocket,
	inPocket,
	Lifeline,
	type PocketAction,
	updateControls,
} from './pocket.ts';
import { prefs, save, type VoiceAct } from './prefs.svelte.ts';
import {
	overheard,
	pauseVoice,
	playVoiceAyah,
	playVoiceSegment,
	prime,
	correct as qariCorrect,
	resumeVoice,
	silence as silenceQari,
	stop as stopQari,
} from './qari.svelte.ts';
import { BASMALA, opens, type Qari } from './qaris.ts';
import {
	ayahCount,
	ayatIn,
	drawQuestions,
	normalizeRange,
	type QuestionBounds,
	switchUnit,
	type Unit,
} from './range.ts';
import { recitation } from './recitation.ts';
import { keepAhead, recording } from './recordings.ts';
import type { Text } from './script.ts';
import { close as closeNotes } from './surface.ts';
import type { AyahKey } from './types.ts';
import { hideTip, showTip, ui } from './ui.svelte.ts';
import { explain, point } from './view.ts';
import { type OpenSlip, VoiceSession } from './voice-session.ts';

export type Phase = 'setup' | 'on' | 'paused' | 'done';
export type VoiceTone = 'you' | 'quiet' | 'asks' | 'corrects' | 'helps' | 'lost' | 'between';

interface Block {
	x: Float32Array<ArrayBuffer>;
	lag: number;
}

const IDLE = 5 * 60_000;
const BETWEEN_MS = 3000;

function shown(x: Sound): { wasMarked: Marked; heardMarked: Marked | null } {
	const gone = x.cls === 'cons_del';
	const alone = (text: string): Marked => ['', text, ''];
	const m = written(x.t, x.units, x.at, gone ? [] : x.heard) ?? {
		was: alone(gone ? write(x.was.slice(0, 1)).replace('\u0652', '') : write(x.was)),
		heard: gone ? null : alone(write(x.heard)),
	};
	return { wasMarked: m.was, heardMarked: m.heard };
}

const spokenText = (x: Text) =>
	spokenVoice(x.words, x.swaps, async (k, p) => (await pageData(p)).v[k].w.map((w) => w.t));

class VoiceMode {
	open = $state(false);
	/** Visiting the mushaf from the end list to inspect a possible slip. */
	get inspecting() {
		return ui.inspecting;
	}
	set inspecting(v: boolean) {
		ui.inspecting = v;
	}
	covering = $derived(this.open && !ui.inspecting);

	act = $state<VoiceAct>('listen');
	phase = $state<Phase>('setup');
	tone = $state<VoiceTone>('quiet');

	unit = $state<Unit>('juz');
	from = $state(1);
	to = $state(1);
	a0 = $state(1);
	a1 = $state(1);
	count = $state(5);
	len = $state(5);
	lenUnit = $state<'ayah' | 'page'>('ayah');

	/** Index within `ayat` of the ayah currently being recited or played. */
	n = $state(0);
	/** Word index within the current ayah. */
	w = $state(0);
	questions = $state<QuestionBounds[]>([]);
	q = $state(0);
	slips = $state<OpenSlip[]>([]);
	/** Dots shown during a sitting (slips plus prompt marks, where prompts are not counted in open slips). */
	prompts = $state(0);

	ayat = $derived.by(() =>
		this.open ? ayatIn({ unit: this.unit, from: this.from, to: this.to, a0: this.a0, a1: this.a1 }) : [],
	);
	k = $derived<AyahKey>(this.ayat[Math.min(this.n, Math.max(0, this.ayat.length - 1))] ?? '1:1');
	stretch = $derived<QuestionBounds>(
		this.act === 'ask' && this.questions[this.q]
			? this.questions[this.q]
			: { from: 0, to: Math.max(0, this.ayat.length - 1) },
	);
	left = $derived(Math.max(1, this.stretch.to - this.n + 1));
	pagesLeft = $derived.by(() => {
		if (!this.ayat.length) return 1;
		const endK = this.ayat[Math.min(this.stretch.to, this.ayat.length - 1)];
		return Math.max(1, pageOfAyah(endK) - pageOfAyah(this.k) + 1);
	});

	#returnPage = 1;
	#run = 0;
	#session = new VoiceSession(pageData, recitation);
	#listener: Listener | null = null;
	#lastStop: Promise<unknown> = Promise.resolve();
	#turn = 0;
	#textTurn = 0;
	#aiming = false;
	#accepting = false; // false during Ask me opening so early recitation is ignored
	#micStop: (() => void) | null = null;
	#recitedAt = 0;
	#lock: WakeLockSentinel | null = null;
	#canResumeListen = false;
	#betweenTimer: ReturnType<typeof setTimeout> | null = null;
	#notices: Notices;

	constructor() {
		this.#notices = new Notices({
			wants: () => prefs.cues,
			ping: playCue,
			afterPings: (ms) => wait(ringing() + ms),
			correct: async (spans, ready) => {
				const prev = this.tone;
				const res = await qariCorrect(spans, () => {
					const ok = ready();
					if (ok) this.tone = 'corrects';
					return ok;
				});
				if (this.tone === 'corrects') this.tone = prev === 'corrects' ? 'you' : prev;
				return res;
			},
			silence: silenceQari,
			rested: () => !this.#aiming && !!this.#listener?.rested,
			inQuestion: (k, w) => {
				const c = recitation.check(k, w);
				return !!c && !c.sound;
			},
			corrected: (spans) => {
				const found = spans.map(({ k, from, to }): [number, number] => [
					this.#session.find(k, from),
					this.#session.find(k, to),
				]);
				this.#listener?.recall(found.filter(([i]) => i >= 0));
			},
		});
		recitation.onChange(() => {
			if (this.open) this.slips = this.#session.openSlips();
		});
	}

	#loud = () => prefs.cues !== 'silent';
	#sayCue(c: 'start' | 'stop') {
		if (this.#loud()) playCue([c]);
	}

	#saveSetup() {
		prefs.voice = {
			act: this.act,
			unit: this.unit,
			from: this.from,
			to: this.to,
			a0: this.a0,
			a1: this.a1,
			count: this.count,
			len: this.len,
			lenUnit: this.lenUnit,
		};
		save();
	}

	/** Opens Voice mode from the mushaf strip. */
	enter() {
		closeNotes();
		dismiss();
		hideTip();
		stopMurajaah();
		stopQari();
		ui.strip = false;
		this.#returnPage = prefs.page;
		if (ui.mode !== 'read') {
			ui.mode = 'read';
			recitation.begin();
			redraw();
		}
		const saved = prefs.voice;
		if (saved) {
			this.act = canListen ? saved.act : 'listen';
			const norm = normalizeRange({
				unit: saved.unit,
				from: saved.from,
				to: saved.to,
				a0: saved.a0,
				a1: saved.a1,
			});
			this.unit = norm.unit;
			this.from = norm.from;
			this.to = norm.to;
			this.a0 = norm.a0;
			this.a1 = norm.a1;
			this.count = saved.count;
			this.len = saved.len;
			this.lenUnit = saved.lenUnit;
		} else {
			const juz = mushafIndex().pages[prefs.page - 1].juz;
			this.act = 'listen';
			this.unit = 'juz';
			this.from = juz;
			this.to = juz;
			this.a0 = 1;
			this.a1 = 1;
			this.count = 5;
			this.len = 5;
			this.lenUnit = 'ayah';
		}
		this.phase = 'setup';
		this.tone = 'quiet';
		this.questions = [];
		this.q = 0;
		this.n = 0;
		this.w = 0;
		this.slips = [];
		this.prompts = 0;
		this.inspecting = false;
		this.open = true;
	}

	/** Drops Voice mode immediately when another mushaf mode takes over. */
	abandon() {
		if (!this.open) return;
		this.#cancelRun();
		void this.#teardownListening(false);
		this.open = false;
		this.inspecting = false;
		this.phase = 'setup';
		this.#clearMediaSession();
	}

	// ---------------------------------------------------------------- setup
	setAct(act: VoiceAct) {
		this.act = canListen ? act : 'listen';
		this.#saveSetup();
	}
	setRange(unit: Unit, from: number, to = from, a0 = this.a0, a1 = this.a1) {
		const norm = normalizeRange({ unit, from, to, a0, a1 });
		this.unit = norm.unit;
		this.from = norm.from;
		this.to = norm.to;
		this.a0 = norm.a0;
		this.a1 = norm.a1;
		this.n = 0;
		this.#saveSetup();
	}
	useUnit(unit: Unit) {
		const next = switchUnit(
			{ unit: this.unit, from: this.from, to: this.to, a0: this.a0, a1: this.a1 },
			unit,
		);
		this.unit = next.unit;
		this.from = next.from;
		this.to = next.to;
		this.a0 = next.a0;
		this.a1 = next.a1;
		this.n = 0;
		this.#saveSetup();
	}
	setAyah(side: 'from' | 'to', n: number) {
		if (side === 'from') this.setRange('sura', this.from, this.to, n, this.a1);
		else this.setRange('sura', this.from, this.to, this.a0, n);
	}
	pickEnd(side: 'from' | 'to' | 'a0' | 'a1', n: number) {
		if (side === 'a0' || side === 'a1') this.setAyah(side === 'a0' ? 'from' : 'to', n);
		else if (side === 'from') {
			if (this.unit === 'sura')
				this.setRange('sura', n, Math.max(n, this.to), 1, n > this.to ? ayahCount(n) : this.a1);
			else this.setRange(this.unit, n, Math.max(n, this.to));
		} else if (this.unit === 'sura') this.setRange('sura', Math.min(n, this.from), n, this.a0, ayahCount(n));
		else this.setRange(this.unit, Math.min(n, this.from), n);
	}
	setCount(n: number) {
		this.count = Math.max(1, Math.min(20, Math.trunc(n)));
		this.#saveSetup();
	}
	setLength(len: number, lenUnit: 'ayah' | 'page') {
		this.len = len;
		this.lenUnit = lenUnit;
		this.#saveSetup();
	}
	setQari(q: Qari) {
		prefs.qari = q;
		save();
	}

	// ---------------------------------------------------------------- lifecycle
	start() {
		if (!this.ayat.length) return;
		if (this.act !== 'listen' && !canListen) return;
		stopMurajaah();
		stopQari();
		hideTip();
		this.#saveSetup();
		this.#cancelRun();
		this.n = 0;
		this.w = 0;
		this.q = 0;
		this.slips = [];
		this.prompts = 0;
		this.questions = [];
		this.#canResumeListen = false;

		if (this.act === 'listen') {
			prime();
			this.phase = 'on';
			this.tone = 'quiet';
			this.#syncControls();
			void this.#runListen(false);
			return;
		}
		if (this.#loud()) wake();
		prime();
		this.#session.beginSitting();
		if (this.act === 'ask') {
			this.questions = drawQuestions(this.ayat, this.count, this.len, this.lenUnit);
			if (this.questions[0]) this.n = this.questions[0].from;
		}
		this.phase = 'on';
		this.tone = this.act === 'ask' ? 'asks' : 'quiet';
		this.#syncControls();
		void this.#beginListening(false);
	}

	/** Stop during Listen returns to setup. */
	stopToSetup() {
		this.#cancelRun();
		stopQari();
		this.#canResumeListen = false;
		void this.#teardownListening(false);
		this.phase = 'setup';
		this.tone = 'quiet';
		this.questions = [];
		this.n = 0;
		this.w = 0;
		this.#clearMediaSession();
	}

	/** Hold to finish (or Stop from lock screen): judges open take and goes to end list (or setup for Listen). */
	async finish() {
		if (this.act === 'listen') {
			this.stopToSetup();
			return;
		}
		if (this.phase !== 'on' && this.phase !== 'paused') return;
		this.#cancelRun();
		const wasOn = this.phase === 'on';
		await this.#teardownListening(true);
		if (wasOn) this.#sayCue('stop');
		this.slips = this.#session.openSlips();
		this.phase = 'done';
		this.tone = 'quiet';
		this.#clearMediaSession();
	}

	/** Close button (×): returns to mushaf, or shows end list if a drill/ask already heard recitation. */
	async leave() {
		if (this.phase === 'setup' || this.phase === 'done' || this.act === 'listen') {
			this.#closeToMushaf();
			return;
		}
		// drill or ask while on or paused: judge open take; show end list if anything was recited, else return to mushaf
		this.#cancelRun();
		const wasOn = this.phase === 'on';
		await this.#teardownListening(true);
		if (wasOn) this.#sayCue('stop');
		this.slips = this.#session.openSlips();
		this.#clearMediaSession();
		if (this.#session.heardAny) {
			this.phase = 'done';
			this.tone = 'quiet';
		} else {
			this.#closeToMushaf();
		}
	}

	#closeToMushaf() {
		this.#cancelRun();
		stopQari();
		void this.#teardownListening(false);
		this.#clearMediaSession();
		this.open = false;
		this.inspecting = false;
		this.phase = 'setup';
		point(null);
		recitation.begin();
		ui.mode = 'read';
		goPage(this.#returnPage);
		redraw();
	}

	/** Whole-screen tap: pause or resume. */
	toggle() {
		if (this.phase === 'on') void this.pause();
		else if (this.phase === 'paused') void this.resume();
	}

	async pause() {
		if (this.phase !== 'on') return;
		this.#cancelRun();
		if (this.act === 'listen') {
			pauseVoice();
			this.#canResumeListen = true;
			this.phase = 'paused';
			this.#syncControls();
			return;
		}
		await this.#teardownListening(true);
		this.#sayCue('stop');
		this.slips = this.#session.openSlips();
		this.phase = 'paused';
		this.#syncControls();
	}

	async resume() {
		if (this.phase !== 'paused') return;
		if (this.act === 'listen') {
			this.phase = 'on';
			this.#syncControls();
			void this.#runListen(this.#canResumeListen);
			return;
		}
		if (this.#loud()) wake();
		prime();
		this.phase = 'on';
		this.#syncControls();
		void this.#beginListening(true);
	}

	/** Hidden browser page (not in Android pocket mode): stops Hear me recite / Ask me; Listen keeps playing. */
	onHidden() {
		if (!this.open || this.phase !== 'on' || this.act === 'listen') return;
		void this.pause();
	}

	// ---------------------------------------------------------------- Listen playback
	skip(by: number) {
		if (this.act !== 'listen' || (this.phase !== 'on' && this.phase !== 'paused')) return;
		const next = Math.max(0, Math.min(this.ayat.length - 1, this.n + by));
		this.n = next;
		this.#canResumeListen = false;
		if (this.phase === 'on') {
			this.#cancelRun();
			void this.#runListen(false);
		} else {
			silenceQari();
			this.#syncControls();
		}
	}

	async #runListen(resume: boolean) {
		const mine = ++this.#run;
		if (resume) {
			this.#canResumeListen = false;
			const res = await resumeVoice(() => {
				if (mine === this.#run && this.phase === 'on') {
					this.#canResumeListen = true;
					this.phase = 'paused';
					this.#syncControls();
				}
			});
			if (mine !== this.#run) return;
			if (res === 'paused') return;
			if (res === 'error') {
				this.stopToSetup();
				return;
			}
			if (res !== 'done') return;
			if (this.n + 1 >= this.ayat.length) {
				this.stopToSetup();
				return;
			}
			this.n++;
		}
		for (;;) {
			if (mine !== this.#run) return;
			const k = this.ayat[this.n];
			if (!k) {
				this.stopToSetup();
				return;
			}
			this.#syncControls();
			const after = this.ayat[this.n + 1];
			if (after) {
				void recording(prefs.qari, after).catch(() => {});
				if (opens(after)) void recording(prefs.qari, BASMALA).catch(() => {});
			}
			const res = await playVoiceAyah(k, true, () => {
				if (mine === this.#run && this.phase === 'on') {
					this.#canResumeListen = true;
					this.phase = 'paused';
					this.#syncControls();
				}
			});
			if (mine !== this.#run) return;
			if (res === 'paused') return;
			if (res === 'error') {
				this.stopToSetup();
				return;
			}
			if (res !== 'done') return;
			if (this.n + 1 >= this.ayat.length) {
				this.stopToSetup();
				return;
			}
			this.n++;
		}
	}

	// ---------------------------------------------------------------- Drill & Ask me
	#cancelRun() {
		this.#run++;
		if (this.#betweenTimer) clearTimeout(this.#betweenTimer);
		this.#betweenTimer = null;
	}

	async #teardownListening(judgeOpen: boolean) {
		this.#accepting = false;
		silenceQari();
		this.#notices.over();
		const l = this.#listener;
		this.#listener = null;
		this.#micStop?.();
		this.#micStop = null;
		endPocket();
		this.#lock?.release().catch(() => {});
		this.#lock = null;
		if (l) {
			if (judgeOpen) {
				const p = l.stop().catch((e) => console.warn('voice: stop', e));
				this.#lastStop = p;
				await p;
			} else {
				const p = l.stop().catch(() => {});
				this.#lastStop = p;
			}
		}
		void this.#lastStop.then(() => {
			if (this.phase !== 'on') restCues();
		});
	}

	async #beginListening(resuming: boolean) {
		const mine = ++this.#run;
		const stale = () => mine !== this.#run;

		const ctx = new AudioContext();
		void ctx.resume();
		this.#notices.begin();

		let stream: MediaStream;
		try {
			stream = await navigator.mediaDevices.getUserMedia({
				audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
			});
		} catch (e) {
			console.warn('voice: microphone', e);
			void ctx.close();
			if (!stale()) void this.#micLost();
			return;
		}
		const letGo = () => {
			for (const track of stream.getTracks()) track.stop();
			void ctx.close();
		};
		if (stale()) return letGo();

		beginVoice((action) => this.#onPocketAction(action));
		let line = new Lifeline(performance.now());
		this.#recitedAt = performance.now();
		const watch = setInterval(() => {
			if (stale() || this.phase !== 'on') return;
			const now = performance.now();
			if (now - this.#recitedAt >= IDLE) void this.#idleStop();
			else if (inPocket() && line.still(now) === 'gone') void this.#micLost();
		}, 1000);
		this.#micStop = () => {
			clearInterval(watch);
			letGo();
		};
		stream.getAudioTracks()[0].onended = () => {
			if (!stale() && this.phase === 'on') void this.#micLost();
		};

		try {
			let early: Block[] | null = [];
			const mic = async () => {
				await ctx.audioWorklet.addModule(asset('listen/recorder.js'));
				if (stale()) return;
				const node = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 0 });
				node.port.onmessage = ({ data }: MessageEvent<Block>) => {
					if (stale()) return;
					const { x, lag } = data;
					if (
						inPocket() &&
						line.hears(!x.some(Boolean), x.length / ctx.sampleRate, performance.now()) === 'gone'
					) {
						void this.#micLost();
						return;
					}
					beat();
					const qari = overheard() || !this.#accepting;
					if (qari) x.fill(0);
					let sum = 0;
					for (const v of x) sum += v * v;
					const rms = Math.sqrt(sum / x.length);
					this.#notices.hears(rms, qari);
					if (early) {
						if (this.#accepting) early.push(data);
					} else if (this.#accepting) {
						this.#listener?.push(x, lag);
					}
				};
				ctx.createMediaStreamSource(stream).connect(node);
			};
			const model = openModel((part) => {
				if (!stale() && part < 1) showTip(t().getting(Math.floor(part * 100)), 20000);
			});
			await Promise.all([mic(), model]);
			if (stale()) return;
			hideTip();
			line = new Lifeline(performance.now());
			this.#recitedAt = performance.now();
			if (!prefs.listened) {
				prefs.listened = true;
				save();
			}
			await this.#lastStop;
			if (stale()) return;
			this.#keepLit();

			const runStretch = async (resumeHere: boolean) => {
				if (stale()) return;
				this.#accepting = false;
				const curStretch = this.ayat.slice(this.stretch.from, this.stretch.to + 1);
				if (!curStretch.length) return void this.finish();

				if (this.act === 'ask' && resumeHere && this.tone === 'between') {
					await this.#advanceQuestion(mine, ctx.sampleRate, runStretch);
					return;
				}

				const aimExisting = resumeHere && (this.act === 'drill' || this.tone !== 'asks');
				const aimed = await this.#session.aim(curStretch, { ask: this.act === 'ask' });
				if (!aimed || stale()) return;
				const resumePos = aimExisting ? this.#session.find(this.k, this.w) : -1;
				const startPos = Math.max(resumePos, aimed.startPos);

				if (this.act === 'ask' && !aimExisting && aimed.opening) {
					this.n = this.stretch.from;
					this.w = 0;
					this.tone = 'asks';
					this.#syncControls();
					const res = await playVoiceSegment(aimed.opening.k, 0, aimed.opening.to, true);
					if (stale()) return;
					if (res === 'error') {
						await this.#teardownListening(false);
						this.phase = 'setup';
						return;
					}
					if (res !== 'done') return;
					if (aimed.doneImmediately) {
						await this.#afterQuestionSettled(mine, ctx.sampleRate, runStretch);
						return;
					}
				}

				this.#aiming = true;
				const text = await spokenText(aimed.text);
				if (stale()) return;
				this.#aiming = false;

				const l = new Listener({
					rate: ctx.sampleRate,
					open: () => openSession(ctx.sampleRate),
					judge: judgeTake,
					onHeard: (events, turn) => {
						this.#recitedAt = performance.now();
						if (stale() || turn !== this.#turn || this.#aiming) return;
						const out = this.#session.heard(events);
						this.n = this.stretch.from + this.#session.place.ayahIndex;
						this.w = this.#session.place.w;
						if (this.tone !== 'corrects' && this.tone !== 'helps') this.tone = 'you';
						this.slips = this.#session.openSlips();
						if (out.endedAyah) this.#notices.at(out.endedAyah);
						this.#notices.heard(out);
						this.#syncControls();
						if (out.needMore) void this.#extendMore(mine);
					},
					onJudged: (events, turn) => {
						if (stale() || turn !== this.#textTurn || this.#aiming) return;
						const out = this.#session.judged(events.filter((e) => this.#session.begun(e.i)));
						this.slips = this.#session.openSlips();
						if (out.slips) navigator.vibrate?.(12);
						explain(out.first);
						this.#notices.heard(out);
					},
					onSounds: (xs) => {
						if (stale()) return;
						const out = this.#session.sounds(xs.map((x) => ({ ...x, ...shown(x) })));
						this.slips = this.#session.openSlips();
						if (out.slips) navigator.vibrate?.(12);
						explain(out.first);
					},
					onSettled: (turn) => {
						if (stale() || turn !== this.#textTurn || this.#aiming) return;
						if (!this.#session.settled()) return;
						if (this.act === 'drill') void this.finish();
						else void this.#afterQuestionSettled(mine, ctx.sampleRate, runStretch);
					},
					onLate: () => showTip(t().late, 5000),
					onError: (e) => {
						console.warn('voice: listen', e);
						if (!stale()) void this.#failListening(t().noEar);
					},
				});
				this.#listener = l;
				this.#textTurn = ++this.#turn;
				l.text(text, startPos, this.#turn);
				if (prefs.cues === 'reciter') void keepAhead(prefs.qari, curStretch[0]);
				this.n = this.stretch.from + this.#session.place.ayahIndex;
				this.w = this.#session.place.w;
				this.tone = 'you';
				this.#accepting = true;
				if (early) {
					for (const { x, lag } of early.slice(-120)) l.push(x, lag);
					early = null;
				}
				this.#sayCue('start');
				this.#syncControls();
			};

			this.#stretchRunner = (resumeHere) => runStretch(resumeHere);
			await runStretch(resuming);
		} catch (e) {
			console.warn('voice:', e);
			if (!stale()) void this.#failListening(t().noEar);
		}
	}

	#stretchRunner: ((resumeHere: boolean) => Promise<void>) | null = null;

	async #extendMore(mine: number) {
		const more = await this.#session.more();
		if (!more || mine !== this.#run) return;
		try {
			const text = await spokenText(more);
			if (mine !== this.#run) return;
			this.#listener?.more(text);
		} catch (e) {
			console.warn('voice: more', e);
		}
	}

	async #afterQuestionSettled(
		mine: number,
		_rate: number,
		runStretch: (resumeHere: boolean) => Promise<void>,
	) {
		if (mine !== this.#run) return;
		this.#accepting = false;
		const old = this.#listener;
		this.#listener = null;
		if (old) {
			const p = old.stop().catch(() => {});
			this.#lastStop = p;
			await p;
		}
		if (mine !== this.#run) return;
		this.slips = this.#session.openSlips();
		if (this.q + 1 >= this.questions.length) {
			await this.finish();
			return;
		}
		this.tone = 'between';
		this.#syncControls();
		await new Promise<void>((ok) => {
			this.#betweenTimer = setTimeout(ok, BETWEEN_MS);
		});
		this.#betweenTimer = null;
		if (mine !== this.#run) return;
		this.q++;
		await runStretch(false);
	}

	async #advanceQuestion(mine: number, _rate: number, runStretch: (resumeHere: boolean) => Promise<void>) {
		if (mine !== this.#run) return;
		if (this.q + 1 >= this.questions.length) {
			await this.finish();
			return;
		}
		this.q++;
		await runStretch(false);
	}

	async #idleStop() {
		this.#cancelRun();
		await this.#teardownListening(true);
		this.#sayCue('stop');
		this.slips = this.#session.openSlips();
		this.#clearMediaSession();
		showTip(t().idle, 20_000);
		if (this.#session.heardAny) {
			this.phase = 'done';
			this.tone = 'quiet';
		} else {
			this.phase = 'setup';
			this.tone = 'quiet';
		}
	}

	async #micLost() {
		this.#cancelRun();
		const hadMic = this.phase === 'on';
		await this.#teardownListening(true);
		if (hadMic) this.#sayCue('stop');
		this.slips = this.#session.openSlips();
		this.#clearMediaSession();
		showTip(t().noMic, 20_000);
		if (this.#session.heardAny) {
			this.phase = 'done';
			this.tone = 'lost';
		} else {
			this.#closeToMushaf();
			showTip(t().noMic, 20_000);
		}
	}

	async #failListening(why: string) {
		this.#cancelRun();
		await this.#teardownListening(true);
		this.#sayCue('stop');
		this.slips = this.#session.openSlips();
		this.#clearMediaSession();
		showTip(why, 4000);
		this.phase = this.#session.heardAny ? 'done' : 'setup';
		this.tone = 'quiet';
	}

	#keepLit() {
		const mine = this.#run;
		if (this.phase !== 'on' || this.act === 'listen') return;
		navigator.wakeLock
			?.request('screen')
			.then((l) => {
				if (this.#run !== mine) return void l.release();
				void this.#lock?.release().catch(() => {});
				this.#lock = l;
			})
			.catch(() => {});
	}

	// ---------------------------------------------------------------- controls during recitation
	back() {
		if (this.phase !== 'on' || this.act !== 'drill') return;
		silenceQari();
		this.#notices.moved();
		const pos = this.#session.back();
		this.n = this.stretch.from + this.#session.place.ayahIndex;
		this.w = this.#session.place.w;
		this.#listener?.seek(pos, ++this.#turn);
		this.#syncControls();
	}

	async again() {
		if (this.phase !== 'on' || this.act !== 'ask') return;
		if (this.#betweenTimer) {
			clearTimeout(this.#betweenTimer);
			this.#betweenTimer = null;
		}
		this.#accepting = false;
		silenceQari();
		this.#notices.moved();
		const old = this.#listener;
		this.#listener = null;
		if (old) {
			const p = old.stop().catch(() => {});
			this.#lastStop = p;
			await p;
		}
		if (this.phase !== 'on') return;
		await this.#stretchRunner?.(false);
	}

	async nextQuestion() {
		if (this.act !== 'ask' || (this.phase !== 'on' && this.phase !== 'paused')) return;
		if (this.#betweenTimer) {
			clearTimeout(this.#betweenTimer);
			this.#betweenTimer = null;
		}
		if (this.phase === 'paused') {
			if (this.q + 1 >= this.questions.length) {
				this.slips = this.#session.openSlips();
				this.phase = 'done';
				this.#clearMediaSession();
				return;
			}
			this.q++;
			this.tone = 'asks';
			this.phase = 'on';
			void this.#beginListening(false);
			return;
		}
		this.#accepting = false;
		silenceQari();
		this.#notices.moved();
		const old = this.#listener;
		this.#listener = null;
		if (old) {
			const p = old.stop().catch(() => {});
			this.#lastStop = p;
			await p;
		}
		if (this.phase !== 'on') return;
		this.slips = this.#session.openSlips();
		if (this.q + 1 >= this.questions.length) {
			await this.finish();
			return;
		}
		this.q++;
		await this.#stretchRunner?.(false);
	}

	async prompt() {
		if (this.phase !== 'on' || this.act === 'listen' || this.tone === 'asks' || this.tone === 'between')
			return;
		const span = this.#session.prompt();
		if (!span) return;
		const mine = this.#run;
		this.prompts++;
		this.tone = 'helps';
		this.#syncControls();
		const res = await playVoiceSegment(span.k, span.from, span.to, false);
		if (mine !== this.#run) return;
		if (res === 'error') {
			await this.#teardownListening(true);
			this.phase = this.#session.heardAny ? 'done' : 'setup';
			this.tone = 'quiet';
			this.#clearMediaSession();
			return;
		}
		if (res === 'done') {
			this.#listener?.recall([[span.scriptFrom, span.scriptTo]]);
			this.tone = 'you';
			this.#syncControls();
		}
	}

	leftAction() {
		if (this.act === 'listen') this.skip(-1);
		else if (this.act === 'ask') void this.again();
		else this.back();
	}
	rightAction() {
		if (this.act === 'listen') this.skip(1);
		else void this.prompt();
	}

	#onPocketAction(action: PocketAction) {
		if (!this.open || (this.phase !== 'on' && this.phase !== 'paused')) return;
		if (action === 'toggle') this.toggle();
		else if (action === 'prev') this.leftAction();
		else if (action === 'next') this.rightAction();
		else if (action === 'stop') void this.finish();
	}

	// ---------------------------------------------------------------- end list -> mushaf slip inspection
	async inspectSlip(slip: OpenSlip) {
		this.inspecting = true;
		const p = pageOfAyah(slip.k);
		goPage(p);
		await fill(p);
		if (!this.inspecting) return;
		const ws = slip.check.prev.map((x) => Number(x.id.split('/')[1]));
		point({ k: slip.k, from: Math.min(...ws), to: Math.max(...ws) + 1 });
		void repaint();
	}

	doneInspecting() {
		if (!this.inspecting) return;
		dismiss();
		closeNotes();
		stopQari();
		point(null);
		this.inspecting = false;
		this.slips = this.#session.openSlips();
	}

	// ---------------------------------------------------------------- MediaSession & Android lock-screen controls
	statusText(): string {
		const v = t().vm;
		if (this.phase === 'paused') return v.paused;
		if (this.phase === 'done') return v.over;
		if (this.act === 'listen') return v.reciting;
		return v.status[this.tone];
	}

	#syncControls() {
		const v = t().vm;
		const title = refOf(this.k);
		const subtitle = this.statusText();
		const prevLabel = this.act === 'listen' ? v.prev : this.act === 'ask' ? v.again : v.back;
		const nextLabel = this.act === 'listen' ? v.next : v.help;
		const pauseLabel = this.phase === 'paused' ? v.resume : v.pause;
		const stopLabel = this.act === 'listen' ? v.stopListen : t().done;

		if (inPocket()) {
			updateControls({
				title,
				subtitle,
				paused: this.phase === 'paused',
				prevLabel,
				nextLabel,
				pauseLabel,
				stopLabel,
			});
		}

		const m = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
		if (!m) return;
		if (this.phase === 'setup' || this.phase === 'done') {
			this.#clearMediaSession();
			return;
		}
		if (typeof MediaMetadata !== 'undefined') {
			m.metadata = new MediaMetadata({
				title,
				artist: v.acts[this.act],
				album: 'إتقان',
				artwork: [{ src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
			});
		}
		m.playbackState = this.phase === 'on' ? 'playing' : 'paused';
		m.setActionHandler('play', () => this.phase === 'paused' && void this.resume());
		m.setActionHandler('pause', () => this.phase === 'on' && void this.pause());
		m.setActionHandler('previoustrack', () => this.leftAction());
		m.setActionHandler('nexttrack', () => this.rightAction());
		m.setActionHandler('stop', () => void this.finish());
	}

	#clearMediaSession() {
		const m = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
		if (!m) return;
		m.metadata = null;
		m.playbackState = 'none';
		for (const a of ['play', 'pause', 'previoustrack', 'nexttrack', 'stop'] as const)
			m.setActionHandler(a, null);
	}
}

export const voice = new VoiceMode();
