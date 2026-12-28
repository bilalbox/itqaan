// The model that listens: Quran Lab's TajweedFormer (SDK 4, its hosted loader). Loaded the first time the reader asks to be
// listened to, and never before: from then on their browser talks to Quran Lab.
import type { ReferenceWord } from './feedback.ts';
import type { Slip } from './judge.ts';
import type { JudgeAnswer, JudgeRequest } from './judge-worker.ts';
import type { Session, Take, Text } from './listener.ts';
import { type Spoken, spoken } from './spoken.ts';
import type { Expected, Rival } from './swaps.ts';

/** Set in a git-ignored .env file. Without one, this copy of itqaan cannot listen. */
const KEY: string = import.meta.env.VITE_QURANLAB_KEY ?? '';
export const canListen = KEY !== '';

/** the parts of the SDK used here: https://sdk.quranlab.ai/docs */
interface Model {
	calibration: { text: string } | null;
	reference: { fetch(): Promise<void>; words(s: number, a: number): Promise<ReferenceWord[]> } | null;
	tokens: { name(unit: number): string | null };
	defaultContext: string;
	session(o: { sampleRate: number; context: string; heads: readonly string[] }): Session;
}
interface Client {
	prefetch(o: { onProgress(p: { bytesDone: number; bytesTotal: number }): void }): Promise<unknown>;
	model(): Promise<Model>;
	sharing: { isAvailable: boolean };
}
interface Sdk {
	TajweedClient: { create(o: { key: string }): Promise<Client> };
}

class Lab {
	/** there once the reader has listened, in this visit or an earlier one */
	client = $state.raw<Client | null>(null);
}
export const lab = new Lab();

const HEADS = ['log_probs', 'inter1_log_probs'] as const;
let model: Model | null = null;
let worker: Worker | null = null;

const sdk = () => (globalThis as { QuranLab?: Sdk }).QuranLab;
const loader = (): Promise<Sdk> =>
	new Promise((ok, no) => {
		const here = sdk();
		if (here) return ok(here);
		const s = document.createElement('script');
		s.src = 'https://web.quranlab.ai/4/loader.js';
		s.crossOrigin = 'anonymous';
		s.onload = () => {
			const x = sdk();
			if (x) ok(x);
			else no(Error('the loader brought nothing'));
		};
		s.onerror = () => {
			s.remove();
			no(Error('the loader did not load'));
		};
		document.head.append(s);
	});

let connecting: Promise<Client> | null = null;
/** Quran Lab's client, without the model: enough for the reader's choice about sharing recordings. */
export function connect(): Promise<Client> {
	connecting ??= loader()
		.then((x) => x.TajweedClient.create({ key: KEY }))
		.then((c) => {
			lab.client = c;
			return c;
		})
		.catch((e) => {
			connecting = null;
			throw e;
		});
	return connecting;
}
let opening: Promise<void> | null = null;
/** told how the download goes: whoever asked last, also when it was begun before that */
let telling: (part: number) => void = () => {};
/** Is the model ready to listen? */
export const modelIsOpen = () => model !== null;
/** Makes the model ready. part: how much of it is here, 0 to 1. */
export function openModel(onPart?: (part: number) => void): Promise<void> {
	if (onPart) telling = onPart;
	opening ??= (async () => {
		const client = await connect();
		await client.prefetch({ onProgress: (p) => telling(p.bytesTotal ? p.bytesDone / p.bytesTotal : 0) });
		const m = await client.model();
		if (!m.calibration || !m.reference) throw Error('this model has no calibration or reference'); // then nothing may be judged
		await m.reference.fetch();
		model = m;
		worker = judging();
	})().catch((e) => {
		opening = null;
		throw e;
	});
	return opening;
}

export const openSession = (sampleRate: number): Session =>
	model!.session({ sampleRate, context: model!.defaultContext, heads: HEADS });

function judging(): Worker {
	const w = new Worker(new URL('./judge-worker.ts', import.meta.url), { type: 'module' });
	const calibration = model!.calibration!.text;
	w.postMessage({ calibration, context: model!.defaultContext } satisfies JudgeRequest);
	return w;
}
const PATIENCE = 60_000; // ms: far more than the longest take needs, on a slow phone too
let n = 0; // tells the answers apart
let before: Promise<unknown> = Promise.resolve();
/** Has a take judged, once those handed in before it have been. */
export function judgeTake(take: Take): Promise<Slip[]> {
	const judged = before.then(() => judgeNext(take));
	before = judged.catch(() => {});
	return judged;
}
const judgeNext = (take: Take): Promise<Slip[]> =>
	new Promise((ok, no) => {
		const id = ++n;
		const w = worker!;
		// it broke down, or will never answer: without another, no later take would be judged, and listening could not end
		const lost = (why: string) => {
			clearTimeout(timer);
			w.terminate();
			worker = judging();
			no(Error(why));
		};
		const timer = setTimeout(() => lost('the judge does not answer'), PATIENCE);
		w.onerror = () => lost('the judge broke down');
		w.onmessage = ({ data }: MessageEvent<JudgeAnswer>) => {
			if (data.id !== id) return;
			clearTimeout(timer);
			if ('error' in data) no(Error(data.error));
			else ok(data.slips);
		};
		w.postMessage({ id, take } satisfies JudgeRequest);
	});

/** How the words of a script sound, and the wordings they may be confused with. */
export async function voice(
	page: Expected[],
	rivals: Rival[],
	textOf: (k: string, p: number) => Promise<string[]>,
): Promise<Text> {
	const known = new Map<string, Promise<Spoken[]>>();
	const ayah = (k: string, words: () => Promise<string[]> | string[]) => {
		const had = known.get(k);
		if (had) return had;
		const made = (async () => {
			const [s, a] = k.split(':').map(Number);
			const x = spoken(await model!.reference!.words(s, a), await words());
			if (!x) throw Error(`${k}: the page and the reference have different words`);
			return x;
		})();
		known.set(k, made);
		return made;
	};
	const by = new Map<string, string[]>();
	for (const x of page) by.set(x.k, [...(by.get(x.k) ?? []), x.t]);
	const say = (await Promise.all([...by].map(([k, ts]) => ayah(k, () => ts)))).flat();
	const swaps = await Promise.all(
		rivals.map(async ({ i, n, alts }) => ({
			i,
			n,
			alts: (
				await Promise.all(
					alts.map(async (r) => ({
						text: r.text,
						// a wording whose page cannot be read is not listened for
						say: (await ayah(r.k, () => textOf(r.k, r.p)).catch(() => [])).slice(r.at, r.at + r.n),
					})),
				)
			).filter((r) => r.say.length),
		})),
	);
	return { words: page.map((x, i) => ({ say: say[i], a: x.a })), swaps, page };
}

const SIGN: Record<number, string> = {
	31: '\u064e',
	32: '\u0650',
	33: '\u064f',
	34: '\u064e\u0627',
	35: '\u0650\u064a',
	36: '\u064f\u0648',
};
/** Units as letters and signs; a letter with no vowel after it gets a sukun. */
export const write = (units: number[]) =>
	units
		.map(
			(x, i) =>
				SIGN[x] ?? `${x === 30 ? 'ن' : (model?.tokens.name(x) ?? '')}${SIGN[units[i + 1]] ? '' : '\u0652'}`,
		)
		.join('');
