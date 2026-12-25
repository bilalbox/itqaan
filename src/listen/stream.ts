// Audio and text in; what was heard, and the takes, out. The model is handed in, so that tests can stand in for it.
import { Follower, RATE, Resampler } from './engine.ts';
import type { Expected, FromWorker, ToWorker } from './messages.ts';
import { Takes } from './takes.ts';

/** letter log-probabilities for 16 kHz audio and how many frames of them; null when it is too short to say anything */
export type Model = (audio: Float32Array) => Promise<[Float32Array, number] | null>;
export type Send = (m: FromWorker, move?: Transferable[]) => void;

export class Stream {
	#model: Model;
	#send: Send;
	#follower: Follower | null = null;
	#resampler = new Resampler(RATE);
	#busy = false;
	#turn = 0;
	#takes: Takes | null = null; // only while the vowel check is on
	#text: Expected[] = [];
	#heard = 0; // samples so far

	constructor(model: Model, send: Send) {
		this.#model = model;
		this.#send = send;
	}
	/** the rate the microphone gives */
	rate(from: number) {
		this.#resampler = new Resampler(from);
	}
	take(m: Exclude<ToWorker, { type: 'start' }>) {
		switch (m.type) {
			case 'text':
				this.#turn = m.turn;
				this.#follower = new Follower(m.words, m.swaps);
				this.#follower.seek(m.pos);
				this.#follower.at = this.#heard;
				this.#text = m.words;
				this.#takes &&= new Takes(this.#text, this.#heard);
				break;
			case 'more':
				this.#follower?.extend(m.words, m.swaps);
				this.#text = [...this.#text, ...m.words];
				this.#takes?.extend(m.words);
				break;
			case 'seek':
				this.#turn = m.turn;
				this.#follower?.seek(m.pos);
				this.#takes?.drop();
				break;
			case 'takes':
				this.#takes = m.on ? new Takes(this.#text, this.#heard) : null;
				break;
			case 'stop':
				this.#cut(true);
				this.#takes = null;
				break;
			case 'audio': {
				if (!this.#follower) break;
				const x = this.#resampler.push(m.x);
				this.#heard += x.length;
				this.#follower.push(x);
				this.#takes?.push(x);
				void this.#work();
			}
		}
	}
	async #work(): Promise<void> {
		const f = this.#follower;
		if (this.#busy || !f || f.fresh < RATE * 0.3) return;
		this.#busy = true;
		try {
			const turn = this.#turn;
			f.fresh = 0;
			const n = f.buf.length;
			const a = await this.#model(f.buf);
			if (a && f === this.#follower && turn === this.#turn) {
				const ev = f.decodeFirst(n, ...a);
				this.#takes?.follow(ev);
				if (ev.length) this.#send({ type: 'heard', ev, turn });
				this.#cut();
			}
		} catch (e) {
			this.#send({ type: 'error', message: String((e as Error)?.message ?? e) });
		}
		this.#busy = false;
		void this.#work();
	}
	#cut(all = false) {
		for (const k of this.#takes?.ready(all) ?? []) this.#send({ type: 'take', ...k }, [k.pcm.buffer]);
	}
}
