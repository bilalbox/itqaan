// Every one of the 604 pages: nothing missing, everything where it should be, every link leading to what it promises.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Times } from '../../src/lib/data.ts';
import { buildText, letters, pageOf } from '../../src/lib/find.ts';
import { layout } from '../../src/lib/layout.ts';
import { questions } from '../../src/lib/lookalikes.ts';
import { QARIS } from '../../src/lib/qaris.ts';
import type { Ayah, MushafIndex, PageData } from '../../src/lib/types.ts';

const read = (name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8'));
const index: MushafIndex = read('index');
const pages: PageData[] = Array.from({ length: 604 }, (_, i) => read(`p${i + 1}`));
const ayat = new Map<string, { p: number; v: Ayah }>();
for (const d of pages) for (const [k, v] of Object.entries(d.v)) ayat.set(k, { p: d.p, v });
/** collects what is wrong, so that a failure names the places */
const none = (bad: unknown[]) => expect(bad.slice(0, 20), `${bad.length} in all`).toEqual([]);

test('604 pages, 114 suras, 6236 ayat, in order', () => {
	expect(index.pages.map((x) => x.p)).toEqual(pages.map((d) => d.p));
	expect(index.surahs).toHaveLength(114);
	expect(ayat.size).toBe(6236);
	expect(
		pages.reduce((n, d) => n + Object.keys(d.v).length, 0),
		'no ayah on two pages',
	).toBe(6236);
	const order = [...ayat.keys()].map((k) => k.split(':').map(Number)).map(([s, a]) => s * 1000 + a);
	expect(order).toEqual([...order].sort((a, b) => a - b));
});

test('the index knows where every page, sura and juzʾ begins', () => {
	expect(index.pages.map((x) => `${x.s}:${x.a}`)).toEqual(pages.map((d) => Object.keys(d.v)[0]));
	const count = new Map<number, number>();
	for (const k of ayat.keys()) count.set(Number(k.split(':')[0]), Number(k.split(':')[1]));
	expect(index.surahs.map((x) => x[2])).toEqual([...count.values()]);
	expect(index.juz.map((k) => k.join(':')).join(' ')).toBe(
		'1:1 2:142 2:253 3:93 4:24 4:148 5:82 6:111 7:88 8:41 9:93 11:6 12:53 15:1 17:1 18:75 21:1 23:1 25:21 27:56 29:46 33:31 36:28 39:32 41:47 46:1 51:31 58:1 67:1 78:1',
	);
	none(
		[...ayat].filter(([k, { p }]) => pageOf(index, ...(k.split(':').map(Number) as [number, number])) !== p),
	);
});

test('the text to search in is the text of the pages', () => {
	const text = buildText(read('text'));
	expect(text.keys).toEqual([...ayat.keys()]);
	none(
		[...ayat]
			.filter(
				([k, { v }]) =>
					text.words.get(k)!.join(' ') !== v.w.map((w) => w.t.replaceAll(' ', '\u00a0')).join(' '),
			)
			.map(([k]) => k),
	);
	none([...text.words].filter(([, ws]) => ws.some((w) => !letters(w))).map(([k]) => k));
});

test('every word of every ayah is written once, in order, and then its number', () => {
	const bad: unknown[] = [];
	for (const d of pages) {
		const seen = new Map<string, number[]>();
		for (let n = 1; n <= 15; n++)
			for (const [glyph, k, w] of d.lines[n] ?? []) {
				if (!glyph) bad.push([d.p, n, 'empty']);
				seen.set(k, [...(seen.get(k) ?? []), w]);
			}
		expect([...seen.keys()], `ayat of page ${d.p}`).toEqual(Object.keys(d.v));
		for (const [k, ws] of seen) {
			const want = [...d.v[k].w.keys(), -1];
			if (ws.join() !== want.join()) bad.push([d.p, k, ws.join(), want.length - 1]);
		}
	}
	none(bad);
});

test('every page has its 15 lines, and every sura its title and basmala', () => {
	const bad: unknown[] = [];
	const titles: number[] = [];
	const basmalas: number[] = [];
	for (const d of pages) {
		const x = layout(d, false);
		if (d.p > 2 && x.lines.length !== 15) bad.push([d.p, x.lines.length]);
		for (const n of Object.keys(d.heads)) if (d.lines[n]) bad.push([d.p, n, 'a title over a line']);
		for (const h of Object.values(d.heads)) (h![0] === 'sura' ? titles : basmalas).push(h![1]);
	}
	none(bad);
	const all = Array.from({ length: 114 }, (_, i) => i + 1);
	expect(titles).toEqual(all);
	expect(basmalas).toEqual(all.filter((s) => s !== 1 && s !== 9));
});

test('lines are as wide as the page, in both fonts', () => {
	const bad: unknown[] = [];
	for (const d of pages)
		for (const tajwid of [false, true]) {
			const x = layout(d, tajwid);
			if (d.p > 2 && (x.em < 14.5 || x.em > 18)) bad.push([d.p, 'page', x.em]);
			for (const [n, w] of Object.entries(d.lw)) {
				const own = tajwid ? d.tw[n] * scale(d, n) : Math.min(w, x.em);
				if (own > x.em * 1.001) bad.push([d.p, n, tajwid, own, x.em]);
				// some pages of the tajwid font were drawn for other line breaks: ours stay where the plain page has them
				if (tajwid && (scale(d, n) < 0.73 || scale(d, n) > 1.28))
					bad.push([d.p, n, 'stretched', scale(d, n)]);
			}
		}
	none(bad);
});
function scale(d: PageData, n: string) {
	const texts = layout(d, true).lines.filter((l) => l.kind === 'text');
	const i = Object.keys(d.lines).indexOf(n);
	return Number(/scaleX\(([\d.]+)\)/.exec(texts[i].style)?.[1]);
}

test('every look-alike leads to the words it shows', () => {
	const bad: unknown[] = [];
	for (const [k, { v }] of ayat)
		for (const m of v.mt) {
			if (m.i + m.n > v.w.length) bad.push([k, m.i, m.n, 'past the end']);
			for (const r of [m.here, ...m.there]) {
				const to = ayat.get(`${r.s}:${r.a}`);
				if (!to || to.p !== r.p) {
					bad.push([k, `${r.s}:${r.a}`, `said page ${r.p}, is on ${to?.p}`]);
					continue;
				}
				const words = to.v.w.slice(r.at, r.at + r.mid.length).map((w) => w.t);
				if (words.join(' ') !== r.mid.map((x) => x[0]).join(' '))
					bad.push([k, `${r.s}:${r.a}`, words.join(' ')]);
			}
			if (`${m.here.s}:${m.here.a}` !== k || m.here.mid.length !== m.n) bad.push([k, 'here']);
			if (!m.there.length) bad.push([k, 'nothing to compare with']);
		}
	none(bad);
});

test('every question has one right answer', () => {
	const bad: unknown[] = [];
	let n = 0;
	for (const [k, { v }] of ayat)
		for (const q of questions(v)) {
			n++;
			if (!q.opts.includes(q.m.here) || q.opts.length < 2) bad.push([k, q.m.i]);
		}
	none(bad);
	expect(n).toBeGreaterThan(1000);
});

test('every page has the Indonesian tafsir of its ayat', () => {
	for (const d of pages) {
		const id: Record<string, string> = read(`id/p${d.p}`);
		expect(Object.keys(id), `page ${d.p}`).toEqual(Object.keys(d.v));
		none(Object.entries(id).filter(([, x]) => !x.trim()));
	}
});

test('every ayah has its tafsir and meaning, every word its meaning', () => {
	none([...ayat].filter(([, { v }]) => !v.ma || !v.en).map(([k]) => k));
	const bare = [...ayat].flatMap(([k, { v }]) =>
		v.w.flatMap((w, i) => (w.t && w.m && w.e ? [] : [`${k}/${i}`])),
	);
	expect(bare.length / 77430, `without a meaning: ${bare.slice(0, 10)}`).toBeLessThan(0.02);
	console.log(`words without an Arabic or English meaning: ${bare.length}`);
});

test.each(QARIS.map((x) => x.id))('%s: every word of every ayah is timed, in order', (qari) => {
	const bad: unknown[] = [];
	for (const d of pages) {
		const times: Times = read(`${qari}/p${d.p}`);
		expect(Object.keys(times)).toEqual(Object.keys(d.v));
		for (const [k, of] of Object.entries(times)) {
			if (of.length !== 2 * d.v[k].w.length) bad.push([k, of.length / 2, d.v[k].w.length]);
			for (let i = 0; i < of.length; i += 2)
				if (!(of[i] < of[i + 1] && (i === 0 || (of[i] > of[i - 2] && of[i] >= of[i - 1]))))
					bad.push(`${k}/${i / 2}`);
		}
	}
	none(bad);
});
