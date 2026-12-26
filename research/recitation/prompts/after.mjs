// After a qari has corrected a reader: is what they do next followed? The app's own listener with the real model, faster than real time.
// One word is cut out of an ayah; once it is judged the follower is told of it, as the app does, and the reader
// phrase: says it again with the words before, word: says only it, on: goes to the next ayah, over: has begun that while he spoke.
// carry: says the word and the rest of the ayah after it. node after.mjs [out.json], with a dev server that has the key on ITQAAN_DEV or 4180.
import fs from 'node:fs';
import { createRequire } from 'node:module';

const P = new URL('../../../', import.meta.url).pathname;
const { chromium } = createRequire(P)('@playwright/test');
const DEV = process.env.ITQAAN_DEV ?? 'http://localhost:4180';
const AT = { akhdar: 'Ibrahim_Akhdar_32kbps', husary: 'Husary_64kbps' };
const PAIRS = ['2:21', '3:26', '12:4', '16:90', '18:10', '31:17', '49:12', '59:22'];
const WAYS = ['over', 'on', 'phrase', 'word', 'carry'];
const page = {};
for (let p = 1; p <= 604; p++)
	for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(`${P}public/data/p${p}.json`)).v))
		page[k] = { p, w: v.w.map((x) => x.t) };
const file = (k) => k.split(':').map((x) => x.padStart(3, '0')).join('');
const queue = [];
for (const way of WAYS) for (const q of Object.keys(AT))
	for (const [n, a] of PAIRS.entries()) {
		const b = a.replace(/\d+$/, (x) => +x + 1);
		const size = page[a].w.length;
		const i = [Math.floor(size / 3), Math.floor(size / 2), size - 3][n % 3]; // near and far from the end
		const of = (k) => ({ k, w: page[k].w, t: JSON.parse(fs.readFileSync(`${P}public/data/${q}/p${page[k].p}.json`))[k] });
		queue.push({ q, way, i, a: of(a), b: of(b) });
	}
const audio = {};
await Promise.all(
	[...new Set(queue.flatMap((x) => [x.a.k, x.b.k].map((k) => `${AT[x.q]}/${file(k)}`)))].map(async (f) => {
		const r = await fetch(`https://everyayah.com/data/${f}.mp3`);
		if (!r.ok) throw Error(f);
		audio[f] = Buffer.from(await r.arrayBuffer()).toString('base64');
	}),
);
const browser = await chromium.launchPersistentContext(`${P}node_modules/.cache/itqaan-listen`, {});
const out = [];
const tab = async () => {
	const p = await browser.newPage();
	await p.goto(`${DEV}/privacy/`);
	const load = () =>
		p.evaluate(async () => {
			const L = await import('/src/listen/listener.ts');
			const M = await import('/src/listen/model.svelte.ts');
			const Q = await import('/src/lib/qaris.ts');
			await M.openModel(() => {});
			Object.assign(window, { L, M, Q });
		});
	await load().catch(async () => {
		await p.waitForLoadState();
		await load();
	});
	for (let x = queue.shift(); x; x = queue.shift()) {
		const r = await p.evaluate(
			async ([x, A, B]) => {
				const pcm = async (s) => {
					const u = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
					return (await new OfflineAudioContext(1, 16000, 16000).decodeAudioData(u.buffer)).getChannelData(0);
				};
				const [a, b] = [await pcm(A), await pcm(B)];
				const at = (t, i) => (2 * i < t.length ? Math.max(0, t[2 * i] - 4) * 160 : Number.POSITIVE_INFINITY);
				const cut = (s, t, i, j) => s.slice(at(t, i), at(t, j));
				const still = (sec) => new Float32Array(16000 * sec);
				const words = [x.a, x.b].flatMap(({ k, w }) => w.map((t, i) => ({ t, a: i === 0, k })));
				const text = await M.voice(words, [], async () => []);
				const ev = [];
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
					judge: M.judgeTake,
					onHeard: (e) => ev.push(...e.map((y) => ({ ...y, part }))),
					onJudged: (e) => ev.push(...e.map((y) => ({ ...y, part, judged: 1 }))),
					onSounds() {}, onLate() {}, onError: (e) => ev.push({ type: 'error', e: String(e), part }),
				});
				let part = 1;
				const push = async (...ys) => {
					for (const y of ys) for (let i = 0; i < y.length; i += 4000) {
						l.push(y.slice(i, i + 4000));
						const t = performance.now();
						do await new Promise((o) => setTimeout(o, 1));
						while ((!cur?.on || cur.sam - cur.fr * 640 > 32000) && performance.now() - t < 20000);
					}
				};
				l.text(text, 0, 1);
				await push(still(0.4), cut(a, x.a.t, 0, x.i), cut(a, x.a.t, x.i + 1, x.a.w.length), still(1));
				const t0 = performance.now();
				while (!l.rested && performance.now() - t0 < 15000) await push(still(0.25));
				const rested = l.rested;
				part = 2;
				l.recall([[x.i, x.i]]);
				const lead = Q.leadIn(x.a.w, x.i);
				if (x.way === 'phrase') await push(still(0.5), cut(a, x.a.t, lead, x.i + 1), still(0.9));
				if (x.way === 'word') await push(still(0.5), cut(a, x.a.t, x.i, x.i + 1), still(0.9));
				if (x.way === 'carry') await push(still(0.5), cut(a, x.a.t, x.i, x.a.w.length), still(0.9));
				await push(x.way === 'over' ? cut(b, x.b.t, 3, x.b.w.length) : cut(b, x.b.t, 0, x.b.w.length), still(1.5));
				await l.stop();
				return { rested, ev };
			},
			[x, audio[`${AT[x.q]}/${file(x.a.k)}`], audio[`${AT[x.q]}/${file(x.b.k)}`]],
		);
		const n = x.a.w.length;
		const from = n + (x.way === 'over' ? 3 : 0);
		const heard = new Set(r.ev.filter((e) => e.part === 2 && e.type === 'word').map((e) => e.i));
		const next = Array.from({ length: n + x.b.w.length - from }, (_, j) => from + j);
		out.push({
			q: x.q, way: x.way, k: x.a.k, i: x.i, back: n - x.i, rested: r.rested,
			asked: r.ev.some((e) => e.part === 1 && e.type === 'skip' && e.i === x.i),
			again: heard.has(x.i),
			first: heard.has(from),
			missed: next.filter((j) => !heard.has(j)).length,
			of: next.length,
			// what the page would mark: a word of the next ayah
			wrong: r.ev.filter((e) => e.part === 2 && e.type !== 'word' && e.i >= n).map((e) => `${e.type}@${e.i - n}`),
			errors: r.ev.filter((e) => e.type === 'error').length,
		});
	}
};
const first = tab();
await new Promise((ok) => setTimeout(ok, 3000));
await Promise.all([first, ...Array.from({ length: 11 }, tab)]);
await browser.close();
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(out));
for (const way of WAYS) {
	const of = out.filter((x) => x.way === way);
	const sum = (f) => of.reduce((s, x) => s + Number(f(x)), 0);
	console.log(
		way.padEnd(10), 'runs', of.length, '| gap found', sum((x) => x.asked), '| rested', sum((x) => x.rested),
		'| said again, heard', sum((x) => x.again), '| next ayah: first word', sum((x) => x.first),
		`words lost ${sum((x) => x.missed)} of ${sum((x) => x.of)}`, 'wrong marks', sum((x) => x.wrong.length), 'errors', sum((x) => x.errors),
	);
}
for (const x of out)
	if (!x.asked || !x.rested || !x.first || x.missed || x.wrong.length || (/phrase|word|carry/.test(x.way) !== x.again)) console.log('  ', JSON.stringify(x));
