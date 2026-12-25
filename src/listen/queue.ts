// The ayat waiting for the vowel check, one at a time: what goes to the model, what of its answer is shown, and when a device
// is too slow to carry on. The model and the comparison are handed in, so that tests can stand in for them.
import type { Head, Heads, ReferenceWord } from './feedback.ts';
import type { CheckAnswer, CheckRequest } from './feedback-worker.ts';
import type { Take } from './messages.ts';

const SHOW = ['vowel_sub'];
const HEADS = ['log_probs', 'inter1_log_probs'] as const;
const WAITING = 2; // ayat allowed to queue on a slow device
const SIGN: Record<number, string> = {
	31: '\u064e',
	32: '\u0650',
	33: '\u064f',
	34: '\u064e\u0627',
	35: '\u0650\u064a',
	36: '\u064f\u0648',
};

/** the parts of the SDK's loaded model used here: https://sdk.quranlab.ai/docs */
export interface Model {
	calibration?: { text: string };
	reference?: {
		fetch(): Promise<unknown>;
		words(s: number, a: number): Promise<ReferenceWord[]>;
		units(s: number, a: number): Promise<{ units: number[]; words: number[] }>;
	};
	tokens: { name(unit: number): string };
	defaultContext: string;
	listen(o: { from: Float32Array; pace: 'fast'; heads: readonly string[]; context: string }): Promise<{
		chunks: AsyncIterable<unknown>;
		finish(): Promise<{ get(head: string): Head }>;
		reportRecited(s: number, from: number, to: number): void;
	}>;
}
/** the feedback engine, off the main thread */
export type Compare = (
	m: Omit<CheckRequest, 'id'>,
) => Promise<Extract<CheckAnswer, { sites: unknown }>['sites']>;

/** A vowel to look at: the word, what the ayah has, and what was heard. */
export interface Vowel {
	word: number;
	was: string;
	heard: string;
}

export class Queue {
	/** ayat the check has really read */
	checked = 0;
	#waiting: (Take & { done: (xs: Vowel[]) => void })[] = [];
	#busy = false;
	#behind = 0;
	#model: () => Model | null;
	#compare: Compare;
	#slow: () => void;
	#now: () => number;

	/** slow: told once the device has fallen behind twice, after which the caller stops offering takes */
	constructor(model: () => Model | null, compare: Compare, slow: () => void, now = () => performance.now()) {
		this.#model = model;
		this.#compare = compare;
		this.#slow = slow;
		this.#now = now;
	}
	/** the check starts over */
	reset() {
		this.#behind = 0;
	}
	/** what is still waiting no longer matters */
	rest() {
		for (const q of this.#waiting.splice(0)) q.done([]);
	}
	/** Checks one ayah. Resolves with the vowels to look at, or [] when it cannot say. */
	check = (take: Take) =>
		new Promise<Vowel[]>((done) => {
			this.#waiting.push({ ...take, done });
			if (this.#waiting.length > WAITING) {
				this.#waiting.shift()!.done([]);
				this.#late();
			}
			void this.#next();
		});
	#late() {
		if (++this.#behind < 2) return; // following the reader comes first
		this.rest();
		this.#slow();
	}
	async #next() {
		const model = this.#model();
		if (this.#busy || !this.#waiting.length || !model?.reference || !model.calibration) return;
		this.#busy = true;
		const q = this.#waiting.shift()!;
		const [s, a] = q.k.split(':').map(Number);
		const t = this.#now();
		const { tokens, reference, calibration, defaultContext: context } = model;
		let out: Vowel[] = [];
		try {
			const ref = await reference.words(s, a);
			const plain = await reference.units(s, a);
			if (ref.length !== q.words) throw Error(`${q.k}: ${ref.length} words, the page has ${q.words}`);
			const session = await model.listen({ from: q.pcm, pace: 'fast', heads: HEADS, context });
			for await (const _ of session.chunks); // finish() before the last chunk would cut the take short
			const h = await session.finish();
			session.reportRecited(s, a, a);
			const heads = Object.fromEntries(
				HEADS.map((x) => {
					const { frames, classes, values } = h.get(x);
					return [x, { frames, classes, values }];
				}),
			) as Heads;
			if (heads.log_probs.frames < q.pcm.length / 640 - 25) throw Error('the take ended early');
			const sites = await this.#compare({
				heads,
				ref,
				plain,
				stops: q.stops,
				calibration: calibration.text,
				context,
			});
			const write = (units: number[]) => units.map((x) => SIGN[x] ?? tokens.name(x)).join('');
			out = sites
				.filter((x) => SHOW.includes(x.cls))
				.map((x) => ({ word: x.word, was: write(x.was), heard: write(x.heard) }));
			this.checked++;
			if ((this.#now() - t) / 1000 > q.pcm.length / 16000) this.#late();
			else this.#behind = 0;
		} catch (e) {
			const { code, message } = e as { code?: string; message?: string };
			if (code !== 'cancelled') console.warn('vowel check:', code ?? '', message ?? e);
		}
		this.#busy = false;
		q.done(out);
		void this.#next();
	}
}
