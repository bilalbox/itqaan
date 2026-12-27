// The microphone while a reader is listened to, in murājaʿah and in Voice mode: asks for it, notices when it is taken away, and
// passes on its sound. What is said before anyone follows is kept, then followed.
import { beat } from './beat.ts';
import { asset } from './data.ts';
import { inPocket, Lifeline } from './pocket.ts';

/** a tenth of a second from the microphone, and how far the sound is behind the clock */
interface Block {
	x: Float32Array<ArrayBuffer>;
	lag: number;
}
export interface Told {
	/** Is what sounds now not the reader's? Then it is a pause to whoever follows. */
	deaf(): boolean;
	/** how loud a block was */
	hears(rms: number, deaf: boolean): void;
	/** While the phone is locked: no sound comes any more, or it does again. */
	line(what: 'gone' | 'back'): void;
	/** The system took the microphone away. */
	lost(): void;
	/** every second */
	tick(now: number): void;
}
const KEPT = 120; // blocks

export class Microphone {
	#to: Told;
	#ctx = new AudioContext();
	#stream: MediaStream | null = null;
	#watch: ReturnType<typeof setInterval> | undefined;
	#line = new Lifeline(performance.now());
	#early: Block[] = [];
	#follow: ((x: Float32Array, lag: number) => void) | null = null;
	#closed = false;

	/** To be made inside the tap, or Safari keeps it asleep. */
	constructor(to: Told) {
		this.#to = to;
		void this.#ctx.resume();
	}
	get rate(): number {
		return this.#ctx.sampleRate;
	}
	/** Asks for the microphone. False if it was closed meanwhile; throws if it was refused. */
	async open(): Promise<boolean> {
		try {
			this.#stream = await navigator.mediaDevices.getUserMedia({
				audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
			});
		} catch (e) {
			this.close();
			throw e;
		}
		if (this.#closed) {
			this.#letGo();
			return false;
		}
		this.fresh();
		this.#watch = setInterval(() => {
			const now = performance.now();
			this.#to.tick(now);
			if (!this.#closed && inPocket()) this.#told(this.#line.still(now));
		}, 1000);
		this.#stream.getAudioTracks()[0].onended = () => {
			if (!this.#closed) this.#to.lost();
		};
		return true;
	}
	/** Its sound begins to arrive. */
	async start() {
		await this.#ctx.audioWorklet.addModule(asset('listen/recorder.js'));
		if (this.#closed) return;
		const node = new AudioWorkletNode(this.#ctx, 'mic', { numberOfOutputs: 0 });
		node.port.onmessage = ({ data }: MessageEvent<Block>) => this.#block(data);
		this.#ctx.createMediaStreamSource(this.#stream!).connect(node);
	}
	/** What happened to the line before now is not told of. */
	fresh() {
		this.#line = new Lifeline(performance.now());
	}
	/** Passes on what was kept, and then what comes. */
	follow(f: (x: Float32Array, lag: number) => void) {
		this.#follow = f;
		for (const { x, lag } of this.#early.splice(0)) f(x, lag);
	}
	/** Keeps what comes from now on, for whoever follows next. */
	keep() {
		this.#follow = null;
		this.#early = [];
	}
	close() {
		this.#closed = true;
		clearInterval(this.#watch);
		this.#letGo();
	}
	#letGo() {
		for (const x of this.#stream?.getTracks() ?? []) x.stop();
		if (this.#ctx.state !== 'closed') void this.#ctx.close();
	}
	#told(what: 'gone' | 'back' | null) {
		if (what) this.#to.line(what);
	}
	#block({ x, lag }: Block) {
		if (this.#closed) return;
		if (inPocket()) this.#told(this.#line.hears(!x.some(Boolean), x.length / this.rate, performance.now()));
		if (this.#closed) return;
		beat();
		const deaf = this.#to.deaf();
		if (deaf) x.fill(0);
		let sum = 0;
		for (const v of x) sum += v * v;
		this.#to.hears(Math.sqrt(sum / x.length), deaf);
		if (this.#follow) this.#follow(x, lag);
		else {
			this.#early.push({ x, lag });
			if (this.#early.length > KEPT) this.#early.shift();
		}
	}
}
