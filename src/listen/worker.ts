// Runs the model off the page's main thread. Nothing here talks to a server except to load the model file itself. What is done
// with the audio and the text is in stream.ts.
import { fbank } from './engine.ts';
import type { FromWorker, ToWorker } from './messages.ts';
import { Stream } from './stream.ts';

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

async function load(base: string) {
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

const stream = new Stream(
	async (audio) => {
		if (!session) return null;
		const x = fbank(audio);
		const T = x.length / 80;
		if (T < 16) return null;
		const { log_probs: p } = await session.run({
			x: new ort.Tensor('float32', x, [1, T, 80]),
			x_lens: new ort.Tensor('int64', BigInt64Array.of(BigInt(T)), [1]),
		});
		return [p.data, p.dims[1]];
	},
	(m, move) => page.postMessage(m, move),
);

self.onmessage = async ({ data: m }: MessageEvent<ToWorker>) => {
	if (m.type !== 'start') return stream.take(m);
	try {
		stream.rate(m.rate);
		await load(m.base);
		page.postMessage({ type: 'ready' });
	} catch (e) {
		page.postMessage({ type: 'error', message: String((e as Error)?.message ?? e) });
	}
};
