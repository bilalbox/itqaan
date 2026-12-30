// Stands in for the recordings of the qaris, whole suras and single ayat: silence, as long as each test needs.
import { readFileSync } from 'node:fs';
import type { App } from './app.ts';

/** where the recordings of single ayat come from */
export const EVERY = /^https:\/\/(www\.)?everyayah\.com\//;
/** and those of whole suras, in the tests' build (.env.test) */
export const SURAS = /^https:\/\/suras\.test\//;
const TABLE = /\/data\/\w+\/surahs\.json$/;
const COUNTS = (JSON.parse(readFileSync('public/data/text.json', 'utf8')) as unknown[][]).map(
	(x) => x.length,
);
/** a sura is one piece here */
const PIECE = 100_000_000;

const u16 = (...n: number[]) => Buffer.from(n.flatMap((x) => [(x >> 8) & 255, x & 255]));
const u32 = (...n: number[]) => {
	const b = Buffer.alloc(4 * n.length);
	for (const [i, x] of n.entries()) b.writeUInt32BE(x, 4 * i);
	return b;
};
const box = (name: string, ...of: Buffer[]): Buffer => {
	const all = Buffer.concat(of);
	return Buffer.concat([u32(all.length + 8), Buffer.from(name), all]);
};
const RATE = 8000;
const FRAME = Buffer.from([0x00, 0xc8, 0x00, 0x80, 0x23, 0x80]); // 1024 samples of silence, AAC-LC, mono
/** Silence in an .m4a, as the recordings of the suras are. */
export function silence(seconds: number): Buffer {
	const frames = Math.ceil((seconds * RATE) / 1024);
	const long = frames * 1024;
	const matrix = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
	const config = Buffer.from([0x15, 0x88]); // AAC-LC, 8 kHz, mono
	const esds = box(
		'esds',
		u32(0),
		Buffer.from([0x03, 25, 0, 1, 0, 0x04, 17, 0x40, 0x15, 0, 0, 0]),
		u32(32000, 32000),
		Buffer.from([0x05, config.length, ...config, 0x06, 1, 2]),
	);
	const mp4a = box('mp4a', u32(0), u16(0, 1), u32(0, 0), u16(1, 16, 0, 0), u32(RATE * 65536), esds);
	const moov = (at: number) =>
		box(
			'moov',
			box(
				'mvhd',
				u32(0, 0, 0, RATE, long, 0x10000),
				u16(0x100, 0),
				u32(0, 0),
				matrix,
				Buffer.alloc(24),
				u32(2),
			),
			box(
				'trak',
				box('tkhd', u32(7, 0, 0, 1, 0, long, 0, 0), u16(0, 0, 0x100, 0), matrix, u32(0, 0)),
				box(
					'mdia',
					box('mdhd', u32(0, 0, 0, RATE, long), u16(0x55c4, 0)),
					box('hdlr', u32(0, 0), Buffer.from('soun'), Buffer.alloc(13)),
					box(
						'minf',
						box('smhd', u32(0, 0)),
						box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))),
						box(
							'stbl',
							box('stsd', u32(0, 1), mp4a),
							box('stts', u32(0, 1, frames, 1024)),
							box('stsc', u32(0, 1, 1, frames, 1)),
							box('stsz', u32(0, FRAME.length, frames)),
							box('stco', u32(0, 1, at)),
						),
					),
				),
			),
		);
	const ftyp = box('ftyp', Buffer.from('M4A '), u32(0), Buffer.from('M4A isom'));
	return Buffer.concat([
		ftyp,
		moov(ftyp.length + moov(0).length + 8),
		box('mdat', Buffer.alloc(frames * 6, FRAME)),
	]);
}

/**
 * Recordings of silence for every qari. seconds: how long an ayah is, 1:1 also being the basmala before a sura. Returns what was fetched,
 * as 113 or 002058, after the qari where it is a sura. Where the service worker is at work the app's own table is used: how long is then
 * as it is in the real recordings.
 */
export async function qaris(app: App, seconds: (k: string) => number = () => 15): Promise<string[]> {
	const asked: string[] = [];
	const context = app.page.context();
	const headers = { 'access-control-allow-origin': '*' };
	const lead = (s: number) => (s === 1 || s === 9 ? 0 : seconds('1:1'));
	const starts = COUNTS.map((n, i) => {
		let at = lead(i + 1);
		return Array.from({ length: n }, (_, a) => {
			const from = at;
			at += seconds(`${i + 1}:${a + 1}`);
			return Math.round(from * 100);
		});
	});
	const ends = (s: number) => starts[s - 1].at(-1)! / 100 + seconds(`${s}:${COUNTS[s - 1]}`);
	await context.route(TABLE, (r) =>
		r.fulfill({ json: { piece: PIECE, bytes: COUNTS.map(() => 1), speeds: COUNTS.map(() => 1), starts } }),
	);
	await context.route(SURAS, (r) => {
		const [, qari, s, n] = /test\/(\w+)\/pieces\/(\d+)-(\d+)/.exec(r.request().url())!;
		asked.push(`${qari} ${s}`);
		// by the app's own table a sura is in more pieces: all of it is in the first
		return r.fulfill({ body: +n ? Buffer.alloc(0) : silence(ends(+s)), contentType: 'audio/mp4', headers });
	});
	await context.route(EVERY, (r) => {
		const file = r.request().url().split('/').at(-1)!.replace('.mp3', '');
		asked.push(file);
		return r.fulfill({
			body: silence(seconds(`${+file.slice(0, 3)}:${+file.slice(3)}`)),
			contentType: 'audio/mp4',
			headers,
		});
	});
	return asked;
}
/** No recording can be had. */
export async function noQaris(app: App) {
	for (const from of [SURAS, EVERY]) await app.page.context().route(from, (r) => r.abort());
}
