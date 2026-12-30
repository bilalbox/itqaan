// What the app's own listener makes of planted mistakes, and of the same passages said rightly, with the real model and faster than
// real time. Every take is written out as the judge is given it, so that judge.ts can be tried on it again in Node: see judge.mjs.
// node takes.mjs out-folder [filter], with a dev server that has the key on ITQAAN_DEV or 4180.
//
// right: nothing planted. ayah, two: one ayah left out, or two, after a stop. joined: one left out with no stop.
// far: 4 to 8 words left out inside an ayah. word: one left out. other: another word of the same qari's in place of one.
// last, lastother: the same two for the last word of an ayah.
// With CLIPS=folder, the clips of clips.py instead: right, and other with one expected word exchanged for another ayah's, which is
// easier to hear than a real mistake.
import fs from 'node:fs';
import { createRequire } from 'node:module';

const P = new URL('../../../', import.meta.url).pathname;
const { chromium } = createRequire(P)('@playwright/test');
const DEV = process.env.ITQAAN_DEV ?? 'http://localhost:4180';
const [, , OUT, FILTER = ''] = process.argv;
const AT = {
	akhdar: 'Ibrahim_Akhdar_32kbps',
	husary: 'Husary_64kbps',
	hudhaify: 'Hudhaify_64kbps',
	shuraim: 'Saood_ash-Shuraym_64kbps',
};
/** looked at while building, and only once it was built */
const SETS = {
	seen: [['akhdar', 'husary'], ['2:6-9', '55:13-19', '12:4-7', '36:1-9', '78:1-12', '59:21-24', '19:2-7', '26:105-112', '67:1-4', '101:1-8']],
	held: [['hudhaify', 'shuraim'], ['3:26-29', '77:15-24', '18:10-13', '56:1-12', '37:1-11', '23:1-9', '87:1-12', '20:1-8', '49:11-13', '91:1-11']],
};
const WAYS = ['right', 'ayah', 'two', 'joined', 'far', 'word', 'other', 'last', 'lastother'];
const page = {};
for (let p = 1; p <= 604; p++)
	for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(`${P}public/data/p${p}.json`)).v))
		page[k] = { p, w: v.w.map((x) => x.t) };
const file = (k) => k.split(':').map((x) => x.padStart(3, '0')).join('');
let seed = 7;
const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
const letters = (w) => w.replace(/[^\u0621-\u064a]/g, '');
const queue = [];
for (const [set, [qs, ps]] of Object.entries(SETS))
	for (const q of qs)
		for (const r of ps) {
			const [s, a, z] = r.split(/[:-]/).map(Number);
			const ayat = Array.from({ length: z - a + 1 }, (_, i) => `${s}:${a + i}`);
			const n = ayat.map((k) => page[k].w.length);
			for (const way of WAYS) {
				/** what is said: [ayah, first word, word after the last], in order, with a stop where an ayah ends unless told */
				let said = ayat.map((_, i) => [i, 0, n[i]]);
				let at = null;
				const mid = 1 + rnd(ayat.length - 2);
				const long = n.map((x, i) => i).filter((i) => n[i] >= 6);
				if (way === 'ayah' || way === 'joined') at = { i: mid, from: 0, to: n[mid], also: 0 };
				if (way === 'two') {
					if (ayat.length < 5) continue;
					const i = 1 + rnd(ayat.length - 3);
					at = { i, from: 0, to: n[i], also: 1 };
				}
				if (way === 'far') {
					const big = n.map((x, i) => i).filter((i) => n[i] >= 9);
					if (!big.length) continue;
					const i = big[rnd(big.length)];
					const len = 4 + rnd(Math.min(5, n[i] - 6));
					const from = 2 + rnd(n[i] - len - 3);
					at = { i, from, to: from + len, also: 0 };
				}
				if (way === 'word' || way === 'other') {
					if (!long.length) continue;
					const i = long[rnd(long.length)];
					const from = 1 + rnd(n[i] - 3);
					at = { i, from, to: from + 1, also: 0 };
				}
				if (way === 'last' || way === 'lastother') {
					const three = n.map((x, i) => i).filter((i) => n[i] >= 3 && i < n.length - 1);
					const i = three[rnd(three.length)];
					at = { i, from: n[i] - 1, to: n[i], also: 0 };
				}
				if (at) {
					const [l, r2] = [[at.i, 0, at.from], [at.i, at.to, n[at.i]]];
					let put = [];
					if (/other/.test(way)) {
						// a word from elsewhere in the passage, in the same place of an ayah as far as can be, that is written otherwise
						const own = letters(page[ayat[at.i]].w[at.from]);
						const pool = ayat.flatMap((k, i) => page[k].w.map((t, w) => ({ i, w, t })))
							.filter((x) => i_ok(x, at, n, way) && letters(x.t) !== own && letters(x.t).length > 2);
						if (!pool.length) continue;
						const x = pool[rnd(pool.length)];
						put = [[x.i, x.w, x.w + 1, 'put']];
						at.put = x.t;
					}
					said = [...said.slice(0, at.i), ...[l, ...put, r2].filter(([, x, y]) => y > x), ...said.slice(at.i + 1 + at.also)];
				}
				const id = [set, way, q, r.replace(':', '_')].join('.');
				if (new RegExp(FILTER).test(id)) queue.push({ id, set, way, q, ayat, n, said, at });
			}
		}
function i_ok(x, at, n, way) {
	return x.i !== at.i && (way === 'lastother' ? x.w === n[x.i] - 1 : x.w > 0 && x.w < n[x.i] - 1);
}
if (process.env.CLIPS) {
	queue.length = 0;
	const clips = JSON.parse(fs.readFileSync(`${process.env.CLIPS}/clips.json`));
	const all = [...new Set(clips.map((c) => c.k))].flatMap((k) => page[k].w.map((t, w) => ({ k, w, t })));
	for (const [m, c] of clips.entries())
		for (const way of ['right', 'other']) {
			const n = page[c.k].w.length;
			if (way === 'other' && (m % 2 || n < 3)) continue;
			const w = rnd(n);
			const pool = all.filter((x) => letters(x.t) !== letters(page[c.k].w[w]) && letters(x.t).length > 2);
			const put = way === 'other' ? pool[rnd(pool.length)] : null;
			const id = ['clip', way, c.id, c.k.replace(':', '_')].join('.');
			if (new RegExp(FILTER).test(id))
				queue.push({ id, set: 'clip', way, q: 'reader', who: c.who, clip: `${process.env.CLIPS}/${c.id}.wav`, ayat: [c.k], n: [n], said: [[0, 0, n]], at: put && { i: 0, from: w, to: w + 1, also: 0, put: put.t }, put: put && { ...put, p: page[put.k].p } });
		}
}
fs.mkdirSync(`${OUT}/aud`, { recursive: true });
const need = process.env.CLIPS ? [] : [...new Set(queue.flatMap((x) => x.ayat.map((k) => [x.q, k].join())))].map((x) => x.split(','));
for (let i = 0; i < need.length; i += 12)
	await Promise.all(
		need.slice(i, i + 12).map(async ([q, k]) => {
			const f = `${OUT}/aud/${q}-${file(k)}.mp3`;
			if (fs.existsSync(f)) return;
			const r = await fetch(`https://everyayah.com/data/${AT[q]}/${file(k)}.mp3`);
			if (!r.ok) throw Error(f);
			fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
		}),
	);
console.log(queue.length, 'runs');
const browser = await chromium.launchPersistentContext(`${P}node_modules/.cache/itqaan-listen`, {});
const tab = async () => {
	const p = await browser.newPage();
	p.on('pageerror', (e) => console.log('ERR', e.message));
	await p.goto(`${DEV}/privacy/`);
	const load = () =>
		p.evaluate(async () => {
			const L = await import('/src/listen/listener.ts');
			const M = await import('/src/listen/model.svelte.ts');
			const R = await import('/src/lib/passage.ts');
			const D = await import('/src/lib/data.ts');
			await M.openModel(() => {});
			Object.assign(window, { L, M, R, D });
		});
	await load().catch(async () => {
		await p.waitForLoadState();
		await load();
	});
	for (let x = queue.shift(); x; x = queue.shift()) {
		if (fs.existsSync(`${OUT}/${x.id}.json`)) continue;
		const times = x.clip ? [[]] : x.ayat.map((k) => JSON.parse(fs.readFileSync(`${P}public/data/${x.q}/p${page[k].p}.json`))[k]);
		const r = await p.evaluate(
			async ([x, times, pages, auds]) => {
				const pcm = async (s) => {
					const u = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
					return (await new OfflineAudioContext(1, 16000, 16000).decodeAudioData(u.buffer)).getChannelData(0);
				};
				const as = await Promise.all(auds.map(pcm));
				const at = (i, w) => (w === 0 ? 0 : 2 * w < times[i].length ? Math.max(0, times[i][2 * w] - 4) * 160 : as[i].length);
				const still = (sec) => new Float32Array(16000 * sec);
				const wanted = new Set(x.ayat);
				const read = await new R.Passage(D.pageData, null).read(pages, (k) => wanted.has(k));
				const text = await M.voice(read.words, read.swaps, async (k, p) => (await D.pageData(p)).v[k].w.map((w) => w.t));
				if (x.put) {
					const w = (await D.pageData(x.put.p)).v[x.put.k].w.map((y, i) => ({ t: y.t, a: i === 0, k: x.put.k }));
					const { say } = (await M.voice(w, [], async () => [])).words[x.put.w];
					text.words[x.at.from] = { ...text.words[x.at.from], say };
					text.swaps = [];
				}
				const ev = [];
				const takes = [];
				const b64 = (f) => {
					const u = new Uint8Array(f.buffer, f.byteOffset, f.byteLength);
					let s = '';
					for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
					return btoa(s);
				};
				let cur;
				const l = new L.Listener({
					rate: 16000,
					open: () => {
						const s = M.openSession(16000);
						const me = { sam: 0, fr: 0, on: true };
						cur = me;
						return {
							push(y) { me.sam += y.length; s.push(y); },
							chunks: { async *[Symbol.asyncIterator]() { for await (const c of s.chunks) { me.fr += c.heads.get('log_probs')?.frames ?? 0; yield c; } } },
							finish() { me.on = false; return s.finish(); },
							cancel() { me.on = false; return s.cancel(); },
							reportRecited() {},
						};
					},
					judge: async (t) => {
						const { heads, ...rest } = t;
						// where the part of the text that the judge is given begins in the whole
						const lo = text.words.findIndex((w, i) => t.words.every((v, j) => text.words[i + j] === v));
						const slips = await M.judgeTake(t);
						takes.push({ ...rest, lo, slips, frames: heads.log_probs.frames, A: b64(heads.log_probs.values), B: b64(heads.inter1_log_probs.values) });
						return slips;
					},
					onHeard: (e) => ev.push(...e),
					onJudged: (e) => ev.push(...e.map((y) => ({ ...y, judged: 1 }))),
					onSounds: (s) => ev.push(...s.map(({ k, w, cls }) => ({ type: 'sound', k, w, cls }))),
					onLate: () => ev.push({ type: 'late' }),
					onError: (e) => ev.push({ type: 'error', e: String(e) }),
				});
				const push = async (y) => {
					for (let i = 0; i < y.length; i += 4000) {
						l.push(y.slice(i, i + 4000));
						const t = performance.now();
						do await new Promise((o) => setTimeout(o, 1));
						while ((!cur?.on || cur.sam - cur.fr * 640 > 32000) && performance.now() - t < 20000);
					}
				};
				l.text(text, 0, 1);
				await push(still(0.4));
				for (const [n, [i, a, z, put]] of x.said.entries()) {
					let s = as[i].slice(at(i, a), at(i, z));
					const next = x.said[n + 1];
					const over = !next || (next[0] !== i && !put && !next[3]) || (put && x.way === 'lastother');
					if (x.way === 'joined' && next && z === x.n[i] && i === x.at.i - 1) {
						// without the stop: up to where the last word ends
						s = as[i].slice(at(i, a), Math.min(as[i].length, (times[i][2 * z - 1] + 4) * 160));
						await push(s);
						continue;
					}
					await push(s);
					if (over) await push(still(0.7));
				}
				await push(still(1));
				await l.stop();
				return { ev, takes };
			},
			[x, times, [...new Set(x.ayat.map((k) => page[k].p))], x.clip ? [fs.readFileSync(x.clip).toString('base64')] : x.ayat.map((k) => fs.readFileSync(`${OUT}/aud/${x.q}-${file(k)}.mp3`).toString('base64'))],
		);
		fs.writeFileSync(`${OUT}/${x.id}.json`, JSON.stringify({ ...x, ...r }));
		process.stdout.write('.');
	}
};
const first = tab();
await new Promise((ok) => setTimeout(ok, 3000));
await Promise.all([first, ...Array.from({ length: 11 }, tab)]);
await browser.close();
console.log();
