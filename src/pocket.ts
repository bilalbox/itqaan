// A test, linked from nowhere: can itqaan listen while the phone is locked (issue #6)? It opens the microphone and the model as
// listen.svelte.ts does, and writes down what still works while the page is hidden. Nothing recited is judged.
// How to run it, and the Android app that opens it with a microphone service: research/pocket/README.md.
import { play, wake } from './lib/cues.ts';
import { asset } from './lib/data.ts';
import { prefs } from './lib/prefs.svelte.ts';
import { recording } from './lib/recordings.ts';
import type { Session } from './listen/listener.ts';
import { openModel, openSession } from './listen/model.svelte.ts';

const ROW = 5; // seconds in a row of the report
const TAKE = 60; // seconds in a take
const SOUND = 30; // seconds between one sound and the next: a ping, then a qari, in turn
const PING = 440; // Hz: the notes of 'skip' in cues.ts
const KEPT = 'itqaan-pocket';

/** what the Android app knows and a page does not */
interface Shell {
	state(): string;
}
const shell = (globalThis as { Shell?: Shell }).Shell;
const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const go = $<HTMLButtonElement>('go');
const mic = $<HTMLSelectElement>('mic');
const note = $<HTMLInputElement>('note');

let lines: string[] = [];
let sums = '';
const report = () => [sums, ...lines].filter(Boolean).join('\n');
function keep() {
	try {
		localStorage[KEPT] = report(); // so that it is still there if the page is killed
	} catch {}
	if (!document.hidden) $('report').textContent = report();
}
$('report').textContent = localStorage[KEPT] ?? '';

const db = (x: number) => (x > 0 ? Math.round(20 * Math.log10(x)) : -Infinity);
/** how strong one note is in a block of sound */
function tone(x: Float32Array, rate: number, hz: number) {
	const c = 2 * Math.cos((2 * Math.PI * hz) / rate);
	let a = 0;
	let b = 0;
	for (const v of x) [a, b] = [v + c * a - b, a];
	return (Math.sqrt(Math.max(0, a * a + b * b - c * a * b)) * 2) / x.length;
}

interface Row {
	blocks: number;
	dead: number;
	audio: number;
	loud: number;
	lag: number;
	late: number;
	units: number;
}
const row = (): Row => ({ blocks: 0, dead: 0, audio: 0, loud: 0, lag: Infinity, late: 0, units: 0 });

async function run(): Promise<() => Promise<void>> {
	const began = performance.now();
	const at = () => (performance.now() - began) / 1000;
	const clock = (s = at()) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
	const log = (s: string) => {
		lines.push(`${clock()} ${s}`);
		keep();
	};
	lines = [];
	sums = '';
	let over = false;
	let now = row();
	let rowAt = 0;
	let tick = performance.now();
	let hiddenAt: number | null = null;
	// what counts: only while hidden
	const far = { secs: 0, audio: 0, dead: 0, blocks: 0, firstDead: -1, lag: 0, late: 0, behind: 0, units: 0 };
	const rang = { pings: 0, caught: 0, clips: 0, ended: 0 };
	let behind = 0;
	let lag0 = Number.NaN;

	const ctx = new AudioContext();
	void ctx.resume();
	wake();
	const qari = new Audio(); // started inside the tap, as qari.svelte.ts does
	qari.src = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA==';
	void qari.play().catch(() => {});

	log(`${new Date().toISOString()} ${note.value}`);
	log(navigator.userAgent);
	log(shell ? `in the Android app ${shell.state()}` : 'in a browser');
	const stream = await navigator.mediaDevices.getUserMedia({
		audio: {
			channelCount: 1,
			echoCancellation: false,
			noiseSuppression: false,
			autoGainControl: false,
			...(mic.value ? { deviceId: { exact: mic.value } } : {}),
		},
	});
	const track = stream.getAudioTracks()[0];
	const undo: (() => void)[] = [];
	const on = (to: EventTarget, type: string, f: () => void) => {
		to.addEventListener(type, f);
		undo.push(() => to.removeEventListener(type, f));
	};
	const letGo = () => {
		over = true;
		for (const f of undo) f();
		track.stop();
		qari.pause();
		void ctx.close();
	};
	try {
		await mics(track.getSettings().deviceId);
		log(`microphone "${track.label}" ${track.getSettings().sampleRate ?? '?'} Hz, page ${ctx.sampleRate} Hz`);
		for (const e of ['mute', 'unmute', 'ended']) on(track, e, () => log(`! microphone: ${e}`));
		on(ctx, 'statechange', () => log(`! sound in: ${ctx.state}`));
		for (const e of ['freeze', 'resume']) on(document, e, () => log(`! page: ${e}`));
		on(navigator.mediaDevices, 'devicechange', () => {
			log('! microphones or speakers changed');
			void mics(track.getSettings().deviceId);
		});
		on(document, 'visibilitychange', () => {
			flush();
			hiddenAt = document.hidden ? at() : null;
			log(document.hidden ? '--- hidden' : '--- visible');
		});

		$('now').textContent = 'Getting the model';
		await openModel((p) => {
			$('now').textContent = `Getting the model: ${Math.floor(p * 100)}%`;
		});
		const clip = await recording(prefs.qari, '112:1').catch((e) => {
			log(`! no recording of the qari: ${e}`);
			return null;
		});
		log('model ready');

		// ---- the model, in takes, fed as the microphone brings sound
		let session: Session | null = null;
		let pushed = 0;
		let frames = 0;
		let held: Float32Array[] = [];
		const failed = (e: unknown) => log(`! model: ${e}`);
		const open = () => {
			const mine = openSession(ctx.sampleRate);
			session = mine;
			pushed = frames = 0;
			void (async () => {
				let had = 0;
				for await (const { heads, ...chunk } of mine.chunks) {
					frames += heads.get('log_probs')?.frames ?? 0;
					const { decoded } = chunk as unknown as { decoded?: { text: string } };
					const n = decoded?.text.length ?? 0;
					if (n > had) now.units += n - had;
					had = n;
				}
			})().catch(failed);
			for (const x of held.splice(0)) feed(x);
		};
		const feed = (x: Float32Array) => {
			if (!session) {
				held = [...held.slice(-300), x];
				return;
			}
			session.push(x);
			pushed += x.length;
			behind = pushed / ctx.sampleRate - frames / 25;
			if (document.hidden) far.behind = Math.max(far.behind, behind);
			if (pushed > TAKE * ctx.sampleRate) void turn();
		};
		const turn = async () => {
			const old = session;
			session = null;
			const from = performance.now();
			try {
				await old?.finish();
				log(`take ended in ${Math.round(performance.now() - from)} ms`);
			} catch (e) {
				failed(e);
				await old?.cancel().catch(() => {});
			}
			if (over) return;
			try {
				open();
			} catch (e) {
				failed(e);
			}
		};

		// ---- a row every few seconds, from whichever still runs: the sound or the timer
		function flush() {
			const secs = at() - rowAt;
			if (secs < 0.05) return;
			const r = now;
			now = row();
			rowAt = at();
			const lost = Number.isFinite(r.lag) ? Math.max(0, Math.round(r.lag - lag0)) : -1;
			const part = r.blocks ? Math.round((100 * r.dead) / r.blocks) : 0;
			const mark = !r.blocks ? ' NO SOUND ARRIVES' : part > 50 ? ' SILENCED' : '';
			log(
				`${hiddenAt === null ? 'vis' : 'hid'} ${secs.toFixed(1)}s got ${r.audio.toFixed(1)}s ${db(r.loud)}dB zero ${part}% lost ${lost}ms timer +${Math.round(r.late)}ms behind ${behind.toFixed(1)}s units ${r.units}${shell ? ` ${shell.state()}` : ''}${mark}`,
			);
			if (hiddenAt === null) return;
			far.secs += secs;
			far.audio += r.audio;
			far.dead += r.dead;
			far.blocks += r.blocks;
			far.lag = Math.max(far.lag, lost);
			far.late = Math.max(far.late, r.late);
			far.units += r.units;
		}
		const due = () => {
			if (at() - rowAt >= ROW) flush();
			if (at() - soundAt >= SOUND) sound();
			if (!document.hidden)
				$('now').textContent =
					`${clock()} · ${db(level)} dB · model ${behind.toFixed(1)} s behind · lock the phone and recite`;
		};

		// ---- sounds, and whether the microphone hears the ping (it can only without headphones)
		let level = 0;
		let soundAt = at();
		let turns = 0;
		let before = 0;
		let catching: { to: number; most: number; than: number } | null = null;
		const sound = () => {
			soundAt = at();
			if (turns++ % 2 === 0 || !clip) {
				rang.pings++;
				catching = { to: at() + 1.5, most: 0, than: before };
				play(['skip']);
				return;
			}
			rang.clips++;
			const url = URL.createObjectURL(clip);
			const from = at();
			qari.onended = () => {
				rang.ended++;
				log(`qari: played to the end in ${(at() - from).toFixed(1)}s`);
				URL.revokeObjectURL(url);
			};
			qari.onpause = () => qari.ended || log('! qari: paused by the phone');
			qari.src = url;
			qari.play().catch((e) => log(`! qari: ${e}`));
		};

		await ctx.audioWorklet.addModule(asset('listen/recorder.js'));
		const node = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 0 });
		node.port.onmessage = ({ data: { x, lag } }: MessageEvent<{ x: Float32Array; lag: number }>) => {
			if (over) return;
			let sum = 0;
			for (const v of x) sum += v * v;
			level = Math.sqrt(sum / x.length);
			now.blocks++;
			now.audio += x.length / ctx.sampleRate;
			now.loud = Math.max(now.loud, level);
			now.lag = Math.min(now.lag, lag);
			if (Number.isNaN(lag0) || lag < lag0) lag0 = lag;
			if (!sum) {
				now.dead++;
				if (hiddenAt !== null && far.firstDead < 0) {
					far.firstDead = at() - hiddenAt;
					log(`! the first block of pure silence, ${far.firstDead.toFixed(1)}s after hiding`);
				}
			}
			const rung = tone(x, ctx.sampleRate, PING);
			if (catching) {
				catching.most = Math.max(catching.most, rung);
				if (at() > catching.to) {
					const { most, than } = catching;
					const heard = most > 0.0003 && most > than * 3;
					if (heard) rang.caught++;
					log(
						`ping: ${heard ? 'the microphone heard it' : 'not heard by the microphone'} (${db(than)} to ${db(most)}dB)`,
					);
					catching = null;
				}
			} else before = Math.max(before * 0.9, rung);
			feed(x);
			due();
		};
		open();
		ctx.createMediaStreamSource(stream).connect(node);
		rowAt = at();
		const timer = setInterval(() => {
			const t = performance.now();
			now.late = Math.max(now.late, t - tick - 250);
			tick = t;
			due();
		}, 250);
		tick = performance.now();
		undo.push(() => clearInterval(timer));

		return async () => {
			flush();
			letGo();
			await session?.finish().catch(failed);
			const n = (x: number) => x.toFixed(1);
			sums = far.secs
				? [
						`HIDDEN for ${clock(far.secs)}`,
						`sound arrived: ${Math.round((100 * far.audio) / far.secs)}% of the time, ${far.blocks ? Math.round((100 * far.dead) / far.blocks) : 100}% of it pure silence${far.firstDead < 0 ? '' : `, first after ${n(far.firstDead)}s`}`,
						`lost at most ${far.lag}ms, timers late by at most ${n(far.late / 1000)}s`,
						`model at most ${n(far.behind)}s behind, ${far.units} letters and signs heard`,
						`whole run: microphone heard ${rang.caught} of ${rang.pings} pings, the qari played to the end ${rang.ended} of ${rang.clips}`,
						'',
					].join('\n')
				: 'The page was never hidden.\n';
			log('stopped');
			if (shell) for (const x of report().split('\n')) console.info(`pocket ${x}`); // for adb logcat
		};
	} catch (e) {
		letGo();
		throw e;
	}
}

/** Names the microphones, which a page may know only once it is allowed to use one. */
async function mics(used?: string) {
	const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
	const was = mic.value;
	mic.replaceChildren(
		new Option("The phone's own choice", ''),
		...all.filter((d) => d.deviceId).map((d) => new Option(d.label || d.deviceId.slice(0, 8), d.deviceId)),
	);
	mic.value = all.some((d) => d.deviceId === was) ? was : '';
	if (lines.length)
		lines.push(`microphones: ${all.map((d) => `${d.label}${d.deviceId === used ? '*' : ''}`).join(' | ')}`);
}

let stop: (() => Promise<void>) | null = null;
go.onclick = async () => {
	go.disabled = true;
	try {
		if (stop) {
			const f = stop;
			stop = null;
			await f();
			$('now').textContent = 'Stopped. Copy the report before starting again.';
		} else stop = await run();
	} catch (e) {
		lines.push(`! ${e}`);
		$('now').textContent = `It could not start: ${e}`;
		stop = null;
	}
	keep();
	go.textContent = stop ? 'Stop' : 'Start';
	go.disabled = false;
};
$('copy').onclick = async () => {
	const text = $('report').textContent ?? '';
	try {
		await navigator.clipboard.writeText(text);
	} catch {
		// a web view may refuse the clipboard: the old way still works in a tap
		getSelection()?.selectAllChildren($('report'));
		document.execCommand('copy');
		getSelection()?.removeAllRanges();
	}
	$('copy').textContent = 'Copied';
	setTimeout(() => {
		$('copy').textContent = 'Copy report';
	}, 1500);
};
