// The listening without the model: made-up sound that says which unit it is, and a session that reads it back. How well the real
// model hears is measured elsewhere (research/recitation); this is what is done with what it hears.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Calibration, Head } from '../../src/listen/feedback.ts';
import type { Swap, Word } from '../../src/listen/follower.ts';
import { judge } from '../../src/listen/judge.ts';
import { type Event, Listener, Loudness, type Session, type Sound } from '../../src/listen/listener.ts';
import { spoken } from '../../src/listen/spoken.ts';

const FRAME = 640;
const vectors = JSON.parse(readFileSync('tests/fixtures/engine-vectors-v4.0.0.json', 'utf8'));
const calibration: Calibration = JSON.parse(vectors.calibration);

const A = 31;
const I = 32;
/** two letters with their vowels; the last vowel goes at a stop */
const word = (x: number, y: number, a = false, v = A): Word => {
	const mid = [x, v, y, A];
	return { a, say: { mid, start: mid, end: mid.slice(0, 3), alone: mid.slice(0, 3) } };
};
// two ayat, of five words and of four
const words = [
	word(2, 3, true),
	word(4, 5),
	word(6, 7),
	word(8, 9),
	word(10, 11),
	word(12, 13, true),
	word(14, 15),
	word(16, 17),
	word(18, 19),
];
const page = words.map((w, i) => ({ t: `${i}`, a: w.a, k: i < 5 ? '2:1' : '2:2' }));

const quiet = (frames: number) => new Array<number>(frames).fill(0);
const units = (us: number[]) => us.flatMap((u) => [u, u, u, 0]);
const say = (...is: number[]) =>
	is.flatMap((i) => units(words[i + 1] && !words[i + 1].a ? words[i].say.mid : words[i].say.end));
const sound = (frames: number[]) => {
	const x = new Float32Array(frames.length * FRAME);
	frames.forEach((u, t) => {
		if (u) for (let j = 0; j < FRAME; j++) x[t * FRAME + j] = (j % 2 ? 1 : -1) * (0.5 + u / 1000);
	});
	return x;
};
const hear = (x: Float32Array): Head => {
	const frames = Math.floor(x.length / FRAME);
	const values = new Float32Array(frames * 38).fill(Math.log(0.0005));
	for (let t = 0; t < frames; t++) {
		const v = Math.abs(x[t * FRAME + FRAME / 2]);
		values[t * 38 + (v ? Math.round((v - 0.5) * 1000) : 0)] = Math.log(0.98);
	}
	return { frames, classes: 38, values };
};

function begin(swaps: Swap[] = [], pos = 0, slow = 0) {
	const log = {
		live: [] as Event[],
		judged: [] as Event[],
		sounds: [] as Sound[],
		settled: [] as number[][],
		told: [] as number[][],
		open: 0,
		most: 0,
	};
	const open = (): Session => {
		log.most = Math.max(log.most, ++log.open);
		let audio = new Float32Array();
		let read = 0;
		let done = false;
		let wake = () => {};
		const end = () => {
			if (!done) log.open--;
			done = true;
			wake();
		};
		const out = (h: Head) => ({ get: () => h });
		return {
			push(x) {
				if (done) throw Error('pushed to a take that is over');
				const all = new Float32Array(audio.length + x.length);
				all.set(audio);
				all.set(x, audio.length);
				audio = all;
				wake();
			},
			chunks: {
				async *[Symbol.asyncIterator]() {
					while (!done) {
						const to = Math.floor(audio.length / FRAME / 8) * 8;
						if (to > read) {
							const x = audio.slice(read * FRAME, to * FRAME);
							read = to;
							yield { heads: out(hear(x)) };
						} else await new Promise<void>((ok) => (wake = ok));
					}
				},
			},
			async finish() {
				await new Promise((ok) => setTimeout(ok, 5));
				end();
				return out(hear(audio));
			},
			async cancel() {
				end();
			},
			reportRecited: (...x) => log.told.push(x),
		};
	};
	const errors: unknown[] = [];
	const listener = new Listener({
		rate: 16000,
		open,
		judge: async (take) => {
			if (slow) await new Promise((ok) => setTimeout(ok, slow));
			return judge({ ...take, calibration, context: 'c16_l64' });
		},
		onHeard: (e) => log.live.push(...e),
		onJudged: (e) => log.judged.push(...e),
		onSounds: (s) => log.sounds.push(...s),
		onSettled: (...x) => log.settled.push(x),
		onLate: () => errors.push('late'),
		onError: (e) => errors.push(e),
	});
	listener.text({ words, swaps, page }, pos, 1);
	const recite = async (frames: number[], lag: (at: number) => number = () => 0) => {
		const x = sound(frames);
		for (let o = 0; o < x.length; o += 8 * FRAME) {
			listener.push(x.slice(o, o + 8 * FRAME), lag(o / FRAME));
			await new Promise((ok) => setTimeout(ok, 1));
		}
		await new Promise((ok) => setTimeout(ok, 30));
	};
	return { log, listener, recite, errors, live: () => log.live.map((e) => e.i) };
}

test('words appear as they are said, across the stop between two ayat, and nothing is flagged', async () => {
	const x = begin();
	await x.recite([...quiet(10), ...say(0, 1, 2), ...quiet(12)]);
	expect(x.live()).toEqual([0, 1, 2]);
	expect(x.log.told, 'a pause inside an ayah does not end the take').toEqual([]);
	await x.recite([...say(3, 4), ...quiet(20), ...say(5, 6, 7, 8), ...quiet(20)]);
	await x.listener.stop();
	expect(x.live()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
	expect(x.log.told).toEqual([
		[2, 1, 1],
		[2, 2, 2],
	]);
	expect([x.log.judged, x.log.sounds, x.errors]).toEqual([[], [], []]);
	expect([x.log.most, x.log.open], 'one take open at a time, and none left').toEqual([1, 0]);
});

test('a word left out is pointed out once the ayah is over, not before', async () => {
	const x = begin();
	await x.recite([...quiet(10), ...say(0, 1, 3)]);
	expect(x.log.judged).toEqual([]);
	await x.recite([...say(4), ...quiet(20)]);
	expect(x.live()).toEqual([0, 1, 3, 4]);
	expect(x.log.judged).toEqual([{ type: 'skip', i: 2 }]);
});

test('the first word of the next ayah left out', async () => {
	const x = begin();
	await x.recite([...quiet(10), ...say(0, 1, 2, 3, 4), ...quiet(20), ...say(6, 7, 8), ...quiet(20)]);
	expect(x.log.judged).toEqual([{ type: 'skip', i: 5 }]);
});

test('at a pause inside an ayah, what was left out is pointed out, and going back to it is followed', async () => {
	const x = begin();
	await x.recite([...quiet(10), ...say(0, 1, 3), ...quiet(30)]);
	expect(x.log.judged).toEqual([{ type: 'skip', i: 2 }]);
	await x.recite([...say(2, 3, 4), ...quiet(20)]);
	await x.listener.stop();
	expect(x.live()).toEqual([0, 1, 3, 2, 3, 4]);
	expect([x.log.judged.length, x.log.sounds, x.errors]).toEqual([1, [], []]);
	expect([x.log.most, x.log.open]).toEqual([1, 0]);
});

test('a correct reader who pauses and goes on, or takes a run at it again, is told nothing', async () => {
	for (const again of [say(3, 4), say(2, 3, 4), say(1, 2, 3, 4), say(0, 1, 2, 3, 4)]) {
		const x = begin();
		await x.recite([...quiet(10), ...say(0, 1, 2), ...quiet(30), ...again, ...quiet(20)]);
		await x.listener.stop();
		expect(x.live().slice(-2)).toEqual([3, 4]);
		expect([x.log.judged, x.log.sounds, x.errors]).toEqual([[], [], []]);
	}
});

test('a word left out across a pause', async () => {
	const x = begin();
	await x.recite([...quiet(10), ...say(0, 1), ...quiet(30), ...say(3, 4), ...quiet(20)]);
	expect(x.log.judged).toEqual([{ type: 'skip', i: 2 }]);
});

test('going straight back to a word left out, with no pause', async () => {
	const x = begin();
	await x.recite([...quiet(10), ...say(0, 1, 3, 2, 3, 4), ...quiet(20)]);
	expect(x.live()).toEqual([0, 1, 3, 2, 3, 4]);
	expect([x.log.judged, x.log.sounds]).toEqual([[], []]);
});

test('going back one word, or saying only the last again: the last time counts', async () => {
	const x = begin();
	const third = units([8, I, 9, A]);
	await x.recite([...quiet(10), ...say(0, 1, 2), ...third, ...quiet(10), ...say(3, 4), ...quiet(20)]);
	expect([x.live(), x.log.judged, x.log.sounds]).toEqual([[0, 1, 2, 3, 4], [], []]);
	const y = begin();
	await y.recite([
		...quiet(10),
		...say(0, 1, 2, 3),
		...units([10, I, 11]),
		...quiet(5),
		...say(4),
		...quiet(30),
	]);
	expect([y.live(), y.log.judged, y.log.sounds]).toEqual([[0, 1, 2, 3, 4], [], []]);
});

test('the last words of an ayah said again after it has been judged are heard', async () => {
	const x = begin();
	await x.recite([...quiet(10), ...say(0, 1, 2, 4), ...quiet(25)]);
	expect(x.log.judged).toEqual([{ type: 'skip', i: 3 }]);
	await x.recite([...say(3, 4), ...quiet(30)]);
	expect(x.live()).toEqual([0, 1, 2, 4, 3, 4]);
	expect(x.log.judged).toHaveLength(1);
});

test('a wrong vowel before a pause is pointed out there; what was no word, or was cut short, is laid to no other', async () => {
	const x = begin();
	await x.recite([...quiet(10), ...say(0), ...units([4, I, 5, A]), ...say(2), ...quiet(30)]);
	expect(x.log.sounds.map((s) => [s.w, s.cls])).toEqual([[1, 'vowel_sub']]);
	const y = begin();
	await y.recite([...quiet(10), ...say(0, 1), ...units([6, I, 7]), ...quiet(30)]);
	expect([y.live(), y.log.judged, y.log.sounds]).toEqual([[0, 1], [], []]);
	const z = begin();
	await z.recite([...quiet(10), ...say(0, 1), ...units([6, A]), ...quiet(30), ...say(2, 3, 4), ...quiet(20)]);
	expect(z.live().slice(-3)).toEqual([2, 3, 4]);
	expect([z.log.judged, z.log.sounds]).toEqual([[], []]);
});

test('put right before the answer comes: nothing is said', async () => {
	const x = begin([], 0, 400);
	await x.recite([...quiet(10), ...say(0, 1, 3), ...quiet(30), ...say(2, 3, 4), ...quiet(20)]);
	await x.listener.stop();
	expect(x.live()).toEqual([0, 1, 3, 2, 3, 4]);
	expect(x.log.judged).toEqual([]);
});

test('a look-alike wording put right in the same breath is not pointed out', async () => {
	const x = begin([{ i: 2, n: 1, alts: [{ text: 'other', say: [word(20, 7).say] }] }]);
	const other = units([20, A, 7, A]);
	await x.recite([...quiet(10), ...say(0, 1), ...other, ...say(3, 2, 3, 4), ...quiet(20)]);
	expect(x.log.judged).toEqual([]);
});

test('starting late is no slip', async () => {
	const x = begin();
	await x.recite([...quiet(10), ...say(1, 2, 3, 4), ...quiet(20)]);
	expect([x.live(), x.log.judged]).toEqual([[1, 2, 3, 4], []]);
});

test('a changed vowel, a dropped letter and an ending said wrongly before a stop', async () => {
	const x = begin();
	const changed = units([6, I, 7, A]);
	const dropped = units([8, A, A]);
	await x.recite([...quiet(10), ...say(0, 1), ...changed, ...dropped, ...say(4), ...quiet(20)]);
	expect(x.log.sounds.map((s) => [s.k, s.w, s.cls])).toEqual([
		['2:1', 2, 'vowel_sub'],
		['2:1', 3, 'cons_del'],
	]);
	const wrong = units([14, A, 15, I]);
	const right = units(words[7].say.mid); // read on, then a pause: no slip
	await x.recite([...say(5), ...wrong, ...quiet(8), ...right, ...quiet(8), ...say(8), ...quiet(20)]);
	expect(x.log.sounds.slice(2)).toEqual([
		{ k: '2:2', w: 1, cls: 'vowel_sub', was: [15, A], heard: [15, I], t: '6', units: [14, A, 15], at: 2 },
	]);
	expect(x.log.sounds.slice(0, 2).map((s) => [s.t, s.units, s.at])).toEqual([
		['2', words[2].say.mid, 0],
		['3', words[3].say.mid, 2],
	]);
});

test('a vowel dropped, or added inside a word, is not pointed out', async () => {
	const x = begin();
	const less = units([6, 7, A]); // 6, A, 7, A
	await x.recite([...quiet(10), ...say(0, 1), ...less, ...say(3, 4), ...quiet(20)]);
	expect([x.log.judged, x.log.sounds]).toEqual([[], []]);
});

test('another ayah’s wording, also as the last word', async () => {
	const alt = (i: number, ...x: [number, number]): Swap => ({
		i,
		n: 1,
		alts: [{ text: 'other', say: [word(...x).say] }],
	});
	const x = begin([alt(2, 20, 7), alt(4, 21, 22)]);
	await x.recite([
		...quiet(10),
		...say(0, 1),
		...units([20, A, 7, A]),
		...say(3),
		...units([21, A, 22]),
		...quiet(30),
	]);
	expect(x.live(), 'it is not shown as said').toEqual([0, 1, 3]);
	expect(x.log.judged).toEqual([
		{ type: 'swap', i: 2, n: 1, alt: 'other' },
		{ type: 'swap', i: 4, n: 1, alt: 'other' },
	]);
});

test('moved on by hand: what was being said no longer counts', async () => {
	const x = begin();
	await x.recite([...quiet(10), ...say(0, 1, 3)]);
	x.listener.seek(5, 2);
	await x.recite([...quiet(10), ...say(5, 6, 7, 8), ...quiet(20)]);
	expect([x.log.judged, x.log.sounds, x.errors]).toEqual([[], [], []]);
	expect(x.live().slice(-4)).toEqual([5, 6, 7, 8]);
});

test('it rests once an ayah is over and judged, and not while one is being said', async () => {
	const { listener, recite } = begin([], 0, 30);
	expect(listener.rested).toBe(false);
	await recite([...quiet(10), ...say(0, 1)]);
	expect(listener.rested, 'inside an ayah').toBe(false);
	await recite([...say(2, 3, 4), ...quiet(12)]);
	expect(listener.rested, 'not judged yet').toBe(false);
	await new Promise((ok) => setTimeout(ok, 80));
	expect(listener.rested).toBe(true);
	await recite([...quiet(4), ...say(5, 6)]);
	expect(listener.rested, 'they have gone on').toBe(false);
});

test('corrected on a word: it is heard alone, with those before it, or not at all, and the next ayah from its first word', async () => {
	for (const said of [[2], [1, 2], [2, 3, 4], []]) {
		const { log, listener, recite } = begin();
		await recite([...quiet(10), ...say(0, 1, 3, 4), ...quiet(40)]);
		expect(log.judged.filter((e) => e.type === 'skip')).toEqual([{ type: 'skip', i: 2 }]);
		listener.recall([[2, 2]]);
		log.live.length = log.judged.length = 0;
		await recite([
			...quiet(40),
			...(said.length ? [...say(...said), ...quiet(30)] : []),
			...say(5, 6, 7, 8),
			...quiet(40),
		]);
		const heard = new Set([...log.live, ...log.judged].flatMap((e) => (e.type === 'word' ? [e.i] : [])));
		expect([...heard].sort(), `${said}`).toEqual([...said, 5, 6, 7, 8]);
		expect(log.judged.filter((e) => e.type !== 'word' && e.i > 4)).toEqual([]);
	}
});

test('who goes on while being corrected is not said to have left out what was not listened to', async () => {
	const { log, listener, recite } = begin();
	await recite([...quiet(10), ...say(0, 1, 3, 4), ...quiet(40)]);
	listener.recall([[2, 2]]);
	log.judged.length = 0;
	await recite([...say(7, 8), ...quiet(40)]);
	expect(log.live.map((e) => e.i).slice(-2)).toEqual([7, 8]);
	expect(log.judged.filter((e) => e.type !== 'word')).toEqual([]);
});

test('an ayah passed over, or many words of one, is told of as one part', async () => {
	// three ayat of five words
	const three = Array.from({ length: 15 }, (_, i) => word(2 + i, 17 + (i % 12), i % 5 === 0));
	const at = three.map((w, i) => ({ t: `${i}`, a: w.a, k: `2:${1 + Math.floor(i / 5)}` }));
	const says = (...is: number[]) =>
		is.flatMap((i) => units(i % 5 === 4 ? three[i].say.end : three[i].say.mid));
	const start = (from?: number) => {
		const x = begin();
		x.listener.text({ words: three, swaps: [], page: at }, 0, 1, from);
		return x;
	};
	const skips = (x: ReturnType<typeof begin>) => x.log.judged.filter((e) => e.type !== 'word');
	const first = [0, 1, 2, 3, 4];
	const last = [10, 11, 12, 13, 14];
	const stopped = start();
	await stopped.recite([...quiet(10), ...says(...first), ...quiet(20), ...says(...last), ...quiet(20)]);
	expect(skips(stopped)).toEqual([{ type: 'skip', i: 5, n: 5 }]);
	const joined = start();
	await joined.recite([...quiet(10), ...says(...first, ...last), ...quiet(20)]);
	expect(skips(joined)).toEqual([{ type: 'skip', i: 5, n: 5 }]);
	const inside = start();
	await inside.recite([...quiet(10), ...says(0, 1, 7, 8, 9), ...quiet(20)]);
	expect(skips(inside)).toEqual([{ type: 'skip', i: 2, n: 5 }]);
	// sent back, and going on elsewhere all the same
	const sent = start();
	await sent.recite([...quiet(10), ...says(...first), ...quiet(20)]);
	sent.listener.seek(5, 2, 5);
	await sent.recite([...quiet(10), ...says(...last), ...quiet(20)]);
	expect(skips(sent)).toEqual([{ type: 'skip', i: 5, n: 5 }]);
	// at the start of a stretch: a word or two late is no slip, an ayah is; and with no place to begin, nothing is
	for (const [from, said, told] of [
		[0, [2, 3, 4], 0],
		[0, last, 1],
		[undefined, last, 0],
	] as const) {
		const x = start(from);
		await x.recite([...quiet(10), ...says(...said), ...quiet(20)]);
		expect(skips(x)).toHaveLength(told);
	}
}, 20_000);

test('a word that was another altogether is told of, whether it was followed as this one or not', async () => {
	const x = begin();
	await x.recite([...quiet(10), ...say(0, 1), ...units([20, I, 21, 33]), ...say(3, 4), ...quiet(20)]);
	expect(x.log.judged).toEqual([{ type: 'swap', i: 2, n: 1 }]);
	expect(x.log.sounds, 'and not letter by letter').toEqual([]);
});

test('turning the listening off still looks at what was said', async () => {
	const x = begin();
	await x.recite([...quiet(10), ...say(0, 1, 3)]);
	await x.listener.stop();
	expect(x.log.judged).toEqual([{ type: 'skip', i: 2 }]);
	expect(x.log.open).toBe(0);
});

test('a take with sound missing is followed but not judged; a block that only comes late is no loss', async () => {
	const x = begin();
	await x.recite([...quiet(10), ...say(0, 1, 3, 4), ...quiet(40)], (at) => (at > 20 ? 200 : 0));
	expect(x.live()).toEqual([0, 1, 3, 4]);
	expect([x.log.judged, x.errors]).toEqual([[], ['late']]);
	const y = begin();
	await y.recite([...quiet(10), ...say(0, 1, 3, 4), ...quiet(40)], (at) => (at === 24 ? 200 : 0));
	expect([y.log.judged, y.errors]).toEqual([[{ type: 'skip', i: 2 }], []]);
});

test('a stop is a silence long enough, after the word', () => {
	const silence = (xs: Float32Array[], rate: number, from: number, to: number) => {
		const l = new Loudness(rate);
		for (const x of xs) l.push(x);
		return l.silence(from, to);
	};
	const at = (frames: number[], from = 0) => silence([sound(frames)], 16000, from, 1e9);
	expect(at([...say(0), ...quiet(4), ...say(1)])).toBeNull();
	expect(at([...say(0), ...quiet(10), ...say(1)])).toBe((say(0).length - 1) * FRAME);
	expect(at([...quiet(10), ...say(1)], 10 * FRAME)).toBeNull();
	const x = sound([...say(0), ...quiet(10), ...say(1)]);
	const click = (loud: number, long: number) => {
		const y = x.slice();
		y.fill(loud, (say(0).length + 4) * FRAME, (say(0).length + 4) * FRAME + long);
		return silence([y], 16000, 0, 1e9);
	};
	expect(click(0.08, 320), 'a faint click in it').toBe((say(0).length - 1) * FRAME);
	expect(click(0.5, 320), 'a sound in it').toBeNull();
	expect(click(0.08, 960), 'a longer one').toBeNull();
});

test('in noise that hides every silence, a long take still ends with an ayah', async () => {
	const x = begin();
	const noise = (frames: number) => sound(new Array(frames).fill(-0.001)); // loud, and no word to the model
	const recite = async (...xs: Float32Array[]) => {
		for (const y of xs)
			for (let o = 0; o < y.length; o += 8 * FRAME) {
				x.listener.push(y.slice(o, o + 8 * FRAME));
				await new Promise((ok) => setTimeout(ok, 1));
			}
		await new Promise((ok) => setTimeout(ok, 30));
	};
	await recite(noise(760), sound(say(0, 1, 3, 4)), noise(24));
	expect(x.log.judged, 'judged without waiting for a silence').toEqual([{ type: 'skip', i: 2 }]);
	await recite(sound(say(5, 6)), noise(3100), sound(say(7, 8)));
	expect(x.log.told, 'and never longer than can be judged').toEqual([
		[2, 1, 1],
		[2, 2, 2],
	]);
	await x.listener.stop();
	expect(x.live()).toEqual([0, 1, 3, 4, 5, 6, 7, 8]);
	expect([x.log.judged.length, x.log.sounds, x.errors]).toEqual([1, [], []]);
	expect([x.log.most, x.log.open]).toEqual([1, 0]);
});

test('gone on from a place further on that reads alike, then back to where they were: followed again, however far', async () => {
	// an ayah of thirty words, where words 2 and 3 come again as 24 and 25; then another of nine
	const at = (i: number) => (i === 24 || i === 25 ? i - 22 : i);
	const spell = (i: number) => {
		const n = at(i);
		return word(2 + (n % 28), 2 + ((n * 5 + 3 * Math.floor(n / 28) + 1) % 28), i === 0 || i === 30); // no two alike
	};
	const long = Array.from({ length: 39 }, (_, i) => spell(i));
	const { log, listener, recite } = begin();
	listener.text(
		{ words: long, swaps: [], page: long.map((w, i) => ({ t: `${i}`, a: w.a, k: i < 30 ? '7:1' : '7:2' })) },
		0,
		2,
	);
	const say = (from: number, to: number) => units(long.slice(from, to + 1).flatMap((w) => w.say.mid));
	await recite([...quiet(10), ...say(0, 3), ...say(26, 29), ...quiet(30)]);
	expect(log.live.at(-1), 'taken to be further on').toEqual({ type: 'word', i: 29 });
	log.live.length = 0;
	await recite([...say(2, 29), ...quiet(20), ...say(30, 38), ...quiet(30)]);
	expect(log.live.map((e) => e.i)).toEqual(Array.from({ length: 37 }, (_, n) => n + 2));
});

test('the page’s words meet the reference’s', () => {
	const w = (n: number, stoppableAfter = true) => ({
		units: [n, A],
		stoppableAfter,
		forms: [
			{ start: 'wasl', end: 'wasl', mode: 'plain', units: [n, A] },
			{ start: 'wasl', end: 'waqf', mode: 'sukun', units: [n] },
		],
	});
	expect(spoken([w(2), w(3)], ['۞ وَإِذِ', 'قَالَ'])!.map((x) => [x.mid, x.end])).toEqual([
		[[2, A], [2]],
		[[3, A], [3]],
	]);
	expect(spoken([w(2, false), w(3), w(4)], ['حمٓ', 'قَالَ'])!.map((x) => x.end)).toEqual([[2, A, 3], [4]]);
	expect(spoken([w(2)], ['قَالَ', 'رَبِّ'])).toBeNull();
});

test('onSettled fires after each take is judged, even when no slip is found', async () => {
	const x = begin();
	await x.recite([...quiet(10), ...say(0, 1, 2, 3, 4), ...quiet(20)]);
	expect(x.log.judged).toEqual([]);
	expect(x.log.settled, 'the take, and the word after its last').toEqual([[1, 5]]);
	await x.recite([...say(5, 6), ...quiet(4)]);
	x.listener.seek(0, 2);
	await x.recite([...quiet(10), ...say(0, 1), ...quiet(4)]);
	await x.listener.stop();
	expect(x.log.settled, 'one dropped by moving on does not count; the one open at the end does').toEqual([
		[1, 5],
		[2, 2],
	]);
});
