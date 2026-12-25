// The vowel check, on Quran Lab's TajweedFormer (SDK 4, its hosted loader). Loaded only when the reader has switched it on.
// A finished ayah goes through the model in the background; the feedback engine (feedback.ts) then compares the take with it.
// Shown: only a vowel heard as another vowel. Letters and lengths are left out because, on ordinary readers whose recitation was
// accepted as correct, they flag accent (1 word in 7) and not memory; a changed vowel is wrongly flagged in about 1 word in 65.
import { prefs } from '../lib/prefs.svelte.ts';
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
/** Set in a git-ignored .env file. Without one, this copy of itqaan has no vowel check. */
const KEY: string = import.meta.env.VITE_QURANLAB_KEY ?? '';
export const hasLab = KEY !== '';

/** the parts of the SDK used here: https://sdk.quranlab.ai/docs */
interface Client {
	prefetch(o: { onProgress(p: { bytesDone: number; bytesTotal: number }): void }): Promise<unknown>;
	model(): Promise<Model>;
	diagnose(): Promise<Record<string, unknown>>;
	sharing: { isAvailable: boolean };
}
interface Model {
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
interface Sdk {
	TajweedClient: { create(o: { key: string }): Promise<Client> };
}

/** A vowel to look at: the word, what the ayah has, and what was heard. */
export interface Vowel {
	word: number;
	was: string;
	heard: string;
}

class Lab {
	/** slow: paused for this visit, because the device cannot keep up */
	state = $state<'off' | 'loading' | 'ready' | 'slow' | 'failed'>('off');
	/** how much of the model is here, 0 to 1 */
	part = $state(0);
	client = $state.raw<Client | null>(null);
	/** ayat the check has really read */
	checked = 0;
}
export const lab = new Lab();

const watchers = new Set<() => void>();
export const onLab = (f: () => void) => watchers.add(f);
const tell = (state: Lab['state']) => {
	lab.state = state;
	for (const f of watchers) f();
};

let model: Model | null = null;
let worker: Worker | null = null;
let opening: Promise<void> | null = null;
let queue: (Take & { done: (xs: Vowel[]) => void })[] = [];
let busy = false;
let behind = 0;
let n = 0;

const loader = () => {
	const here = () => (globalThis as { QuranLab?: Sdk }).QuranLab;
	return (
		here() ??
		new Promise<Sdk>((ok, no) => {
			const s = document.createElement('script');
			s.src = 'https://web.quranlab.ai/4/loader.js';
			s.crossOrigin = 'anonymous';
			s.onload = () => {
				const sdk = here();
				if (sdk) ok(sdk);
				else no(Error('the loader brought nothing'));
			};
			s.onerror = () => {
				s.remove();
				no(Error('the loader did not load'));
			};
			document.head.append(s);
		})
	);
};
async function start() {
	try {
		tell('loading');
		const { TajweedClient } = await loader();
		lab.client ??= await TajweedClient.create({ key: KEY });
		await lab.client.prefetch({
			onProgress: (p) => {
				lab.part = p.bytesDone / p.bytesTotal;
			},
		});
		model = await lab.client.model();
		if (!model.calibration || !model.reference) throw Error('this model has no calibration or reference'); // then nothing may be judged
		await model.reference.fetch();
		worker = new Worker(new URL('./feedback-worker.ts', import.meta.url), { type: 'module' });
		behind = 0;
		tell('ready');
	} catch (e) {
		console.warn('vowel check:', (e as { code?: string })?.code ?? '', e);
		opening = null;
		tell('failed');
	}
}
export async function useLab() {
	if (!prefs.vowels || !hasLab) return;
	opening ??= start();
	await opening;
}
/** The reader left: what is still waiting no longer matters. */
export function rest() {
	for (const q of queue.splice(0)) q.done([]);
}

/** Checks one ayah. Resolves with the vowels to look at, or [] when it cannot say. */
export const listenTo = (take: Take) =>
	new Promise<Vowel[]>((done) => {
		if (lab.state !== 'ready') return done([]);
		queue.push({ ...take, done });
		if (queue.length > WAITING) {
			queue.shift()!.done([]);
			late();
		}
		void next();
	});
function late() {
	if (++behind < 2) return; // following the reader comes first
	rest();
	tell('slow');
}
function compare(m: Omit<CheckRequest, 'id'>): Promise<Extract<CheckAnswer, { sites: unknown }>['sites']> {
	const w = worker!;
	const id = ++n;
	return new Promise((ok, no) => {
		w.onerror = () => no(Error('worker'));
		w.onmessage = ({ data }: MessageEvent<CheckAnswer>) => {
			if (data.id !== id) return;
			if ('error' in data) no(Error(data.error));
			else ok(data.sites);
		};
		w.postMessage({ ...m, id } satisfies CheckRequest);
	});
}
async function next() {
	if (busy || !queue.length || !model?.reference || !model.calibration) return;
	busy = true;
	const q = queue.shift()!;
	const [s, a] = q.k.split(':').map(Number);
	const t = performance.now();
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
		const sites = await compare({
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
		lab.checked++;
		if ((performance.now() - t) / 1000 > q.pcm.length / 16000) late();
		else behind = 0;
	} catch (e) {
		const { code, message } = e as { code?: string; message?: string };
		if (code !== 'cancelled') console.warn('vowel check:', code ?? '', message ?? e);
	}
	busy = false;
	q.done(out);
	void next();
}
