// What the page is told in the runs of takes.mjs: with the slips the app found then, or, with "again", with those that judge.ts as
// it is now finds in the same takes. node judge.mjs folder [filter] [again] [list]
// JUDGE: another copy of judge.ts to try. The files are shared out over a few processes.
import { fork } from 'node:child_process';
import fs from 'node:fs';

const P = new URL('../../../', import.meta.url).pathname;
const [, , DIR, FILTER = '', ...how] = process.argv;
const PARTS = 6;
const files = fs.readdirSync(DIR).filter((x) => x.endsWith('.json') && new RegExp(FILTER).test(x));
if (process.env.PART) {
	const { judge } = await import(process.env.JUDGE ?? `${P}src/listen/judge.ts`);
	const { calibration } = JSON.parse(fs.readFileSync(`${P}tests/fixtures/engine-vectors-v4.0.0.json`));
	const cal = JSON.parse(calibration);
	const head = (b, frames) => ({ values: new Float32Array(new Uint8Array(Buffer.from(b, 'base64')).buffer), frames, classes: 38 });
	const out = [];
	for (const [, f] of files.entries().filter(([n]) => n % PARTS === Number(process.env.PART))) {
		const x = JSON.parse(fs.readFileSync(`${DIR}/${f}`));
		const start = x.n.map((_, i) => x.n.slice(0, i).reduce((a, b) => a + b, 0));
		const slips = x.takes.flatMap((t) => {
			const heads = { log_probs: head(t.A, t.frames), inter1_log_probs: head(t.B, t.frames) };
			const found = how.includes('again') ? judge({ ...t, heads, calibration: cal, context: 'c16_l64' }) : t.slips;
			return found.map((s) => ({ ...s, i: s.i + t.lo }));
		});
		const at = x.at && { from: start[x.at.i] + x.at.from, to: x.at.also ? start[x.at.i + 2] : start[x.at.i] + x.at.to };
		const inside = (s) => !!at && s.i < at.to && s.i + (s.n ?? 1) > at.from;
		const word = slips.filter((s) => s.type !== 'sound');
		const wrong = word.filter((s) => !inside(s)).length;
		const told = word.some(inside);
		out.push({
			group: `${x.set} ${x.way}`,
			words: x.n.reduce((a, b) => a + b, 0),
			how: !at ? '' : told ? 'told' : slips.some(inside) ? 'sound' : 'none',
			wrong,
			sounds: slips.filter((s) => s.type === 'sound' && !inside(s)).length,
			line:
				((at && !told) || wrong) &&
				`${f.slice(0, -5)} at ${at ? `${at.from}-${at.to}` : '-'} ${x.at?.put ?? ''} | ${slips.map((s) => `${s.cls ?? s.type}@${s.i}${s.n > 1 ? `x${s.n}` : ''}`).join(' ')} | takes ${x.takes.map((t) => `${t.from === undefined ? '' : t.lo + t.from}:${t.heard.map((h) => h.i + t.lo + (h.type === 'swap' ? '!' : '') + (h.stray ? '~' : '')).join(',')}${t.stray ? '~' : ''}`).join(' / ')}`,
		});
	}
	process.send(out, () => process.exit());
} else {
	const parts = await Promise.all(
		Array.from({ length: PARTS }, (_, n) =>
			new Promise((ok, no) => {
				const c = fork(new URL(import.meta.url).pathname, process.argv.slice(2), { env: { ...process.env, PART: String(n) } });
				c.on('message', ok);
				c.on('exit', (code) => code && no(Error(`part ${n}`)));
			}),
		),
	);
	for (const [k, of] of [...Map.groupBy(parts.flat(), (x) => x.group)].sort()) {
		const sum = (f) => of.reduce((n, x) => n + Number(f(x)), 0);
		const planted = of.some((x) => x.how);
		console.log(
			k.padEnd(16), 'runs', String(of.length).padEnd(4), 'words', String(sum((x) => x.words)).padEnd(5),
			planted ? `| planted: told as words ${sum((x) => x.how === 'told')}, only as a sound ${sum((x) => x.how === 'sound')}, not told ${sum((x) => x.how === 'none')}` : '',
			'| elsewhere: words', sum((x) => x.wrong), 'sounds', sum((x) => x.sounds),
		);
		if (how.includes('list')) for (const x of of) if (x.line) console.log('     ', x.line);
	}
}
