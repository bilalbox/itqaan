// The vowel check, on Quran Lab's TajweedFormer (SDK 4, its hosted loader). Loaded only when the reader has switched it on.
// A finished ayah goes through the model in the background; the feedback engine (feedback.ts) then compares the take with it.
// Shown: only a vowel heard as another vowel. Letters and lengths are left out because, on ordinary readers whose recitation was
// accepted as correct, they flag accent (1 word in 7) and not memory; a changed vowel is wrongly flagged in about 1 word in 65.
import { prefs } from '../lib/prefs.svelte.ts';
import type { CheckAnswer, CheckRequest } from './feedback-worker.ts';
import type { Take } from './messages.ts';
import { type Compare, type Model, Queue, type Vowel } from './queue.ts';

export type { Vowel };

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
interface Sdk {
	TajweedClient: { create(o: { key: string }): Promise<Client> };
}

class Lab {
	/** slow: paused for this visit, because the device cannot keep up */
	state = $state<'off' | 'loading' | 'ready' | 'slow' | 'failed'>('off');
	/** how much of the model is here, 0 to 1 */
	part = $state(0);
	client = $state.raw<Client | null>(null);
	/** ayat the check has really read */
	get checked() {
		return queue.checked;
	}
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
let n = 0; // tells the answers apart
let opening: Promise<void> | null = null;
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
		queue.reset();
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
export const rest = () => queue.rest();

/** Checks one ayah. Resolves with the vowels to look at, or [] when it cannot say. */
export const listenTo = (take: Take): Promise<Vowel[]> =>
	lab.state === 'ready' ? queue.check(take) : Promise.resolve([]);

const compare: Compare = (m) => {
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
};
const queue = new Queue(
	() => model,
	compare,
	() => tell('slow'),
);
