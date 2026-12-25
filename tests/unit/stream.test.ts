// The follower, the takes and the bookkeeping between them, with a made-up model. Each sample of the made-up audio says which
// letter is being sounded there, so the model has only to read it back: no recording and no model file are needed.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { letters, STEP } from '../../src/listen/engine.ts';
import type { Expected, FromWorker, Heard } from '../../src/listen/messages.ts';
import { Stream } from '../../src/listen/stream.ts';

const LET = 'ءابتثجحخدذرزسشصضطظعغفقكلمنهوي';
const BLANK = 0,
	SEP = 30,
	V = 31;
const AYAT = ['2:59', '2:60'];
const page = JSON.parse(readFileSync('public/data/p9.json', 'utf8'));
const text: Expected[] = AYAT.flatMap((k) =>
	page.v[k].w.map((w: { t: string }, i: number) => ({ t: w.t, a: i === 0, k })),
);
const first = page.v['2:59'].w.length;

/** a sound held for some 40 ms frames; silence is quiet, everything else is loud */
function sound(token: number, frames: number) {
	return new Float32Array(frames * STEP).fill(token === BLANK ? 0 : 100 + token);
}
const word = (t: string) => [
	sound(SEP, 1),
	...[...letters(t)].flatMap((c) => [sound(LET.indexOf(c) + 1, 3), sound(BLANK, 1)]).slice(0, -1),
];
const model = async (x: Float32Array): Promise<[Float32Array, number]> => {
	const T = Math.floor(x.length / STEP);
	const lp = new Float32Array(T * V).fill(-12);
	for (let t = 0; t < T; t++) {
		const v = x[t * STEP + STEP / 2];
		lp[t * V + (v ? Math.round(v) - 100 : BLANK)] = -0.01;
	}
	return [lp, T];
};

async function recite(words: number[], takes = false) {
	const out: FromWorker[] = [];
	const stream = new Stream(model, (m) => out.push(m));
	stream.take({ type: 'takes', on: takes });
	stream.take({ type: 'text', words: text, swaps: [], pos: 0, turn: 1 });
	const sounds = [sound(BLANK, 30)];
	for (const i of words) {
		if (i === first) sounds.push(sound(BLANK, 30)); // the stop between the two ayat
		sounds.push(...word(text[i].t));
	}
	sounds.push(sound(BLANK, 90));
	for (const s of sounds) {
		stream.take({ type: 'audio', x: s });
		await new Promise((ok) => setTimeout(ok));
	}
	stream.take({ type: 'stop' });
	return {
		heard: out.flatMap((m): Heard[] => (m.type === 'heard' ? m.ev : [])),
		takes: out.flatMap((m) => (m.type === 'take' ? [m] : [])),
	};
}
const saidWords = (ev: Heard[]) => ev.flatMap((e) => (e.type === 'word' ? [e.i] : []));
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i);

test('words recited in order are heard in order', async () => {
	const { heard } = await recite(upTo(8));
	expect(saidWords(heard)).toEqual(upTo(8));
	expect(heard.filter((e) => e.type === 'skip' || e.type === 'swap')).toEqual([]);
});

test('a word left out is heard as left out', async () => {
	const { heard } = await recite(upTo(10).filter((i) => i !== 4));
	expect(heard.filter((e) => e.type === 'skip')).toEqual([{ type: 'skip', i: 4 }]);
});

test('an ayah recited from its start to a stop gives a take', async () => {
	const { takes } = await recite(upTo(first + 3), true);
	expect(takes.map((x) => [x.k, x.words])).toEqual([['2:59', first]]);
});

test('no take while the vowel check is off', async () => {
	expect((await recite(upTo(first + 3))).takes).toEqual([]);
});
