// Runs the model off the page's main thread. Nothing here talks to a server except to load the model file itself.
import { Follower, fbank, RATE, Resampler } from './engine.ts';
import type { Expected, FromWorker, ToWorker } from './messages.ts';
import { Takes } from './takes.ts';

/** the little of ONNX Runtime Web that is used here; its files are in public/listen */
interface Ort {
	env: { wasm: { numThreads: number; wasmPaths: { mjs: string; wasm: string } } };
	Tensor: new (
		type: string,
		data: Float32Array | BigInt64Array,
		dims: number[],
	) => { data: Float32Array; dims: number[] };
	InferenceSession: { create(model: ArrayBuffer): Promise<Session> };
}
interface Session {
	run(inputs: Record<string, unknown>): Promise<{ log_probs: { data: Float32Array; dims: number[] } }>;
}

const page = self as unknown as { postMessage(m: FromWorker, move?: Transferable[]): void };
const MODEL_SIZE = 18850806;

let ort: Ort;
let session: Session | null = null;
let follower: Follower | null = null;
let resampler: Resampler;
let busy = false;
let turn = 0;
let takes: Takes | null = null; // only while the vowel check is on
let text: Expected[] = [];
let heard = 0; // samples so far

async function load(rate: number, base: string) {
	resampler = new Resampler(rate);
	if (session) return;
	ort = await import(/* @vite-ignore */ `${base}ort.js`);
	ort.env.wasm.numThreads = 1;
	ort.env.wasm.wasmPaths = { mjs: `${base}ort-wasm.js`, wasm: `${base}ort-wasm.wasm` };
	const r = await fetch(`${base}model.int8.onnx`);
	if (!r.ok || !r.body) throw Error(`model ${r.status}`);
	const size = Number(r.headers.get('content-length')) || MODEL_SIZE;
	const parts: Uint8Array<ArrayBuffer>[] = [];
	let got = 0;
	const reader = r.body.getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		parts.push(value);
		got += value.length;
		page.postMessage({ type: 'load', part: Math.min(1, got / size) });
	}
	session = await ort.InferenceSession.create(await new Blob(parts).arrayBuffer());
}

async function hear(f: Follower, model: Session): Promise<[Float32Array, number] | null> {
	const x = fbank(f.buf);
	const T = x.length / 80;
	if (T < 16) return null;
	const { log_probs: p } = await model.run({
		x: new ort.Tensor('float32', x, [1, T, 80]),
		x_lens: new ort.Tensor('int64', BigInt64Array.of(BigInt(T)), [1]),
	});
	return [p.data, p.dims[1]];
}
async function work(): Promise<void> {
	const f = follower;
	if (busy || !f || !session || f.fresh < RATE * 0.3) return;
	busy = true;
	try {
		const now = turn;
		f.fresh = 0;
		const n = f.buf.length;
		const a = await hear(f, session);
		if (a && f === follower && now === turn) {
			// audio that arrived meanwhile waits for the next round
			const late = f.buf.slice(n);
			f.buf = f.buf.slice(0, n);
			const ev = f.decode(...a);
			takes?.follow(ev);
			if (late.length) {
				const w = f.fresh;
				f.push(late);
				f.fresh = w;
			}
			if (ev.length) page.postMessage({ type: 'heard', ev, turn });
			cut();
		}
	} catch (e) {
		page.postMessage({ type: 'error', message: String((e as Error)?.message ?? e) });
	}
	busy = false;
	void work();
}
const cut = (all = false) => {
	for (const k of takes?.ready(all) ?? []) page.postMessage({ type: 'take', ...k }, [k.pcm.buffer]);
};

self.onmessage = async ({ data: m }: MessageEvent<ToWorker>) => {
	switch (m.type) {
		case 'start':
			try {
				await load(m.rate, m.base);
				page.postMessage({ type: 'ready' });
			} catch (e) {
				page.postMessage({ type: 'error', message: String((e as Error)?.message ?? e) });
			}
			break;
		case 'text':
			turn = m.turn;
			follower = new Follower(m.words, m.swaps);
			follower.seek(m.pos);
			follower.at = heard;
			text = m.words;
			takes &&= new Takes(text, heard);
			break;
		case 'more':
			follower?.extend(m.words, m.swaps);
			text = [...text, ...m.words];
			takes?.extend(m.words);
			break;
		case 'seek':
			turn = m.turn;
			follower?.seek(m.pos);
			takes?.drop();
			break;
		case 'takes':
			takes = m.on ? new Takes(text, heard) : null;
			break;
		case 'stop':
			cut(true);
			takes = null;
			break;
		case 'audio': {
			if (!follower || !session) break;
			const x = resampler.push(m.x);
			heard += x.length;
			follower.push(x);
			takes?.push(x);
			void work();
		}
	}
};
