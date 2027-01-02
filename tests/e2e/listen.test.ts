// Listening to recordings of 2:59 onwards with Quran Lab's real model. It downloads 55 MB from them once and counts as use of the
// development key, so it runs only when asked for: ITQAAN_LISTEN=1 pnpm e2e listen. The recordings are not ours to publish.
// Run it by itself: a busy computer loses sound, and what has lost sound is not judged.
import { existsSync } from 'node:fs';
import { type BrowserContext, test as base, chromium, type Page } from '@playwright/test';
import { App, expect } from './app.ts';

base.skip(!process.env.ITQAAN_LISTEN, 'set ITQAAN_LISTEN=1');
base.skip(!existsSync('tests/audio/slips.wav'), 'no recordings in tests/audio');
base.setTimeout(100_000);
const DEV = 'http://localhost:4180/'; // only the dev server has the development key

// one browser for all, so that the model is downloaded once; its pages share what is saved, so each test looks only at the screen
let browser: BrowserContext;
base.describe.configure({ mode: 'default' });
const start = async (...args: string[]) => {
	browser = await chromium.launchPersistentContext('node_modules/.cache/itqaan-listen', {
		args: ['--autoplay-policy=no-user-gesture-required', ...args],
		viewport: { width: 390, height: 844 },
		baseURL: DEV,
	});
	const page = await browser.newPage(); // what the last run saved, the page it was on among it
	await page.goto('/privacy/');
	await page.evaluate(() => localStorage.clear());
	await page.close();
};
base.beforeAll(() => start());
base.afterAll(() => browser?.close());
// or they go on listening, and take the computer from the next
base.afterEach(() =>
	Promise.all(
		browser
			.pages()
			.slice(1)
			.map((p) => p.close()),
	),
);
/** a page listening to a recording, with this many ayat of page 9 already shown */
async function recite(file: string, shown: number) {
	const app = new App(await browser.newPage());
	await app.microphone(`tests/audio/${file}.wav`);
	await app.hearTones();
	await app.open({ lang: 'en', cues: 'pings' });
	await app.choose('review');
	for (let i = 0; i < shown; i++) await app.plus();
	await app.listen();
	return app;
}
const said = (app: App, k: string, p = 9) => app.count(`.w[data-k="${k}"]:not(.hid):not(.end)`, p);

base('a recitation is followed, and only what was wrong in it is pointed out', async () => {
	const first = new App(await browser.newPage());
	const asked: string[] = [];
	first.page.on('request', (r) => {
		if (/quranlab|tajweedformer/i.test(new URL(r.url()).host)) asked.push(r.url());
	});
	await first.open({ lang: 'en', cues: 'pings' }); // for the pages after it too
	await first.choose('settings');
	await first.escape();
	await first.choose('review');
	expect(asked, 'nothing is asked of Quran Lab before the first listening').toEqual([]);
	await first.page.close();

	const [slips, vowel, correct, turn] = await Promise.all([
		recite('slips', 1),
		recite('vowel', 1),
		recite('vowel-ok', 1),
		recite('turn', 3),
	]);
	const wait = { timeout: 60_000 };
	await Promise.all([
		(async () => {
			await expect.poll(() => said(slips, '2:59')).toBeGreaterThan(1);
			expect(await slips.flags(), 'nothing is said while the ayah goes on').toEqual([]);
			await expect.poll(() => slips.flags(), wait).toEqual(['2:59/2']);
			await expect.poll(() => said(slips, '2:60'), wait).toBeGreaterThan(12);
			await expect
				.poll(() => slips.tones(), {
					...wait,
					message: 'it began; a word was left out, told at the next breath',
				})
				.toMatch(/^523 784 440 440/);
			await slips.page.click('[data-ear]'); // the recording ends inside the ayah
			// two letters this reciter does say are at the edge of what the model hears, and in some runs it misses them
			const flags = async () => (await slips.flags()).filter((x) => !['2:60/9', '2:60/10'].includes(x));
			await expect.poll(flags).toEqual(['2:59/2', '2:60/8']);
			const gap = slips.word('2:60', 8);
			await expect(gap, 'the ayah is not over: the word is marked, and not given away').toHaveClass(/hid/);
			for (const [what, tones] of [
				['another wording', '587 466 587'],
				['it stopped', '523 349'],
			])
				await expect.poll(() => slips.tones(), what).toContain(tones);
			await gap.click();
			await expect(gap, 'a tap shows it').not.toHaveClass(/hid/);
			await expect(slips.chooser(), 'and says what it is about').toContainText('As in another place');
			await expect(slips.chooser(), 'what it heard').toContainText('بَجَ');
			await expect(slips.chooser(), 'and what the ayah has').toContainText('فَجَ');
			await slips.page.screenshot({ path: 'test-results/swap.png' });
			await slips.page.click('[data-r=fine]');
			await slips.wait(300);
			expect(await flags(), 'taken back').toEqual(['2:59/2']);
			const mic = await slips.page.evaluate(() => {
				const w = window as unknown as {
					tracks: MediaStreamTrack[];
					asked: { audio: MediaTrackConstraints };
				};
				return [w.tracks.every((x) => x.readyState === 'ended'), w.asked.audio.noiseSuppression];
			});
			expect(mic, 'the microphone is let go, and gave plain sound').toEqual([true, false]);
		})(),
		(async () => {
			await expect.poll(() => said(vowel, '2:60'), wait).toBeGreaterThan(1);
			expect(await vowel.flags(), 'not while they recite').toEqual([]);
			expect(await vowel.tones(), 'and with no ping').toBe('523 784');
			await vowel.page.click('[data-ear]');
			await expect.poll(() => vowel.flags(), wait).toEqual(['2:59/4']);
			await expect(vowel.tip(), 'it says where').toContainText('59');
			expect((await vowel.marks())['2:59/4'], 'no weak word').toBeUndefined();
			await vowel.page.click('.w.slip');
			await expect(vowel.chooser()).toContainText('Vowel');
			await expect(vowel.chooser().locator('b'), 'in the whole word').toHaveText(['غَيۡرِ', 'غَيۡرَ']);
			await expect(vowel.chooser().locator('mark')).toHaveText(['رِ', 'رَ']);
			await expect(vowel.page.locator('.w.slip'), 'in its own colour').toHaveClass(/sound/);
			await vowel.page.screenshot({ path: 'test-results/vowel.png' });
		})(),
		(async () => {
			await expect.poll(() => said(correct, '2:60'), wait).toBeGreaterThan(1);
			expect(await said(correct, '2:59')).toBe(18);
			expect(await correct.flags()).toEqual([]);
		})(),
		(async () => {
			await expect.poll(() => said(turn, '2:62', 10), wait).toBeGreaterThan(3);
			await turn.wait(600);
			expect(await turn.pageNumber()).toBe(10);
			expect(await turn.flags()).toEqual([]);
		})(),
	]);
});

/** What the page plays reaches its own microphone, as it does from a loudspeaker; and the reader can be stopped while it plays. */
const loudspeaker = (page: Page) =>
	page.addInitScript(() => {
		const w = window as unknown as { heard: number; from: AudioBufferSourceNode; gate: GainNode };
		w.heard = 0;
		const played: HTMLAudioElement[] = [];
		let mic: MediaStreamAudioDestinationNode | undefined;
		const join = (a: HTMLAudioElement) =>
			mic && (mic.context as AudioContext).createMediaElementSource(a).connect(mic);
		const Plain = window.Audio;
		window.Audio = function (this: unknown) {
			const a = new Plain();
			a.addEventListener('playing', () => a.src.startsWith('blob:') && w.heard++);
			played.push(a);
			join(a);
			return a;
		} as unknown as typeof Audio;
		const make = AudioContext.prototype.createMediaStreamDestination;
		AudioContext.prototype.createMediaStreamDestination = function () {
			mic = make.call(this);
			played.forEach(join);
			return mic;
		};
		const source = AudioContext.prototype.createBufferSource;
		AudioContext.prototype.createBufferSource = function () {
			w.from = source.call(this);
			w.gate = this.createGain();
			const { from, gate } = w;
			from.connect = (to: AudioNode | AudioParam) => {
				(AudioNode.prototype.connect as (to: AudioNode) => AudioNode).call(from, gate);
				gate.connect(to as AudioNode);
				return to as AudioNode & undefined;
			};
			return from;
		};
	});

const pace = (page: Page, x: number) =>
	page.evaluate((x) => {
		const w = window as unknown as { from: AudioBufferSourceNode; gate: GainNode };
		w.from.playbackRate.value = x;
		w.gate.gain.value = x; // stopped, it would hold its last sample, which is not silence
	}, x);

const akhdar = (page: Page) =>
	page.route('https://everyayah.com/**', (r) =>
		r.fulfill({
			path: 'tests/audio/akhdar-059.mp3',
			contentType: 'audio/mpeg',
			headers: { 'access-control-allow-origin': '*' },
		}),
	);

base('a word left out is said by the qari once the ayah is over, and the reader is followed on', async () => {
	const app = new App(await browser.newPage());
	const { page } = app;
	await page.goto('/privacy/');
	await page.evaluate(() => localStorage.clear());
	await akhdar(page);
	await app.microphone('tests/audio/slips.wav', { at: 17.4, long: 16 });
	await loudspeaker(page);
	await app.hearTones();
	await app.open({ lang: 'en', cues: 'reciter' });
	await app.choose('review');
	await app.plus();
	await app.listen();
	const heard = () => page.evaluate(() => (window as unknown as { heard: number }).heard);
	await expect.poll(heard, { message: 'unasked', timeout: 60_000 }).toBe(1);
	expect(await said(app, '2:60'), 'in the stop after the ayah').toBe(0);
	expect(await app.tones(), 'the ping comes first').toContain('440 440');
	await expect(page.locator('#playing')).toBeVisible();
	await expect(page.locator('#playing'), 'and he stops').toHaveCount(0, { timeout: 15_000 });
	expect(await app.flags(), 'he does not put it right for the reader').toEqual(['2:59/2']);
	await expect.poll(() => said(app, '2:60'), { timeout: 30_000 }).toBeGreaterThan(6);
	expect(await app.word('2:60', 0).getAttribute('class'), 'from the first word').not.toMatch(/hid/);
	expect(await app.flags()).toContain('2:59/2');
	expect(await heard(), 'once').toBe(1);
	await page.close();
});

/** As when the phone is locked: hidden, and no frame is ever drawn. app: in the Android app, or in a browser. */
const lockable = (page: Page, app: boolean) =>
	page.addInitScript((app) => {
		const frame = window.requestAnimationFrame;
		let locked = false;
		Object.defineProperty(document, 'hidden', { get: () => locked });
		window.requestAnimationFrame = (f) => frame((t) => (locked ? window.requestAnimationFrame(f) : f(t)));
		const lock = () => {
			locked = true;
			document.dispatchEvent(new Event('visibilitychange'));
		};
		Object.assign(window, { lock }, app ? { Shell: { listening: (on: boolean) => on } } : {});
	}, app);
const lock = (page: Page) => page.evaluate(() => (window as unknown as { lock(): void }).lock());

base(
	'locked in the Android app: corrected, followed on, told of a dead microphone, and stopped',
	async () => {
		const app = new App(await browser.newPage());
		const { page } = app;
		await page.goto('/privacy/');
		await page.evaluate(() => localStorage.clear());
		await akhdar(page);
		await app.microphone('tests/audio/slips.wav', { at: 17.4, long: 16, hiss: true });
		await loudspeaker(page);
		await app.hearTones();
		await lockable(page, true);
		await app.open({ lang: 'en', cues: 'reciter' });
		await app.choose('review');
		await app.plus();
		await app.listen();
		await lock(page);
		await expect(page.locator('[data-ear]')).toHaveAttribute('data-ear', 'on');
		const heard = () => page.evaluate(() => (window as unknown as { heard: number }).heard);
		await expect.poll(heard, { timeout: 60_000 }).toBe(1);
		await expect(page.locator('#playing'), 'he ends without a frame drawn').toHaveCount(0, {
			timeout: 15_000,
		});
		await expect.poll(() => said(app, '2:60'), { timeout: 30_000 }).toBeGreaterThan(6);
		const tones = await app.tones();
		expect(tones, 'it was listening all along').not.toContain('523 349');
		await pace(page, 0); // nothing but zeros from here on
		await expect.poll(() => app.tones(), { timeout: 10_000 }).toMatch(/523 349$/);
		await expect(page.locator('[data-ear]'), 'and ready for its return').toHaveAttribute('data-ear', 'on');
		await pace(page, 1);
		await expect.poll(() => app.tones(), { timeout: 10_000 }).toMatch(/523 349 523 784/);
		expect(await app.tones(), 'each said once').not.toContain('523 784 523 784');
		await page.evaluate(() => dispatchEvent(new Event('itqaan-stop')));
		await expect(page.locator('[data-ear]')).toHaveAttribute('data-ear', '');
		await page.close();
	},
);

base(
	'locked in the Android app: five minutes with nothing recited end it, and not a pause shorter than that',
	async () => {
		const app = new App(await browser.newPage());
		const { page } = app;
		await page.goto('/privacy/');
		await page.evaluate(() => localStorage.clear());
		await page.addInitScript(() => {
			const now = performance.now.bind(performance);
			let on = 0;
			performance.now = () => now() + on;
			const told: boolean[] = [];
			const later = (s: number) => {
				on += s * 1000;
			};
			Object.assign(window, { later, told });
		});
		await app.microphone('tests/audio/turn.wav', { at: 0, long: 6, hiss: true });
		await app.hearTones();
		await lockable(page, true);
		await page.addInitScript(() => {
			const { told } = window as unknown as { told: boolean[] };
			Object.assign(window, { Shell: { listening: (on: boolean) => told.push(on) > 0 && on } });
		});
		await app.open({ lang: 'en', cues: 'pings' });
		await app.choose('review');
		for (let i = 0; i < 3; i++) await app.plus();
		await app.listen();
		await lock(page);
		const later = (s: number) =>
			page.evaluate((s) => (window as unknown as { later(s: number): void }).later(s), s);
		const ear = page.locator('[data-ear]');
		await later(280);
		await app.wait(2500);
		await expect(ear, 'a long pause is not the end').toHaveAttribute('data-ear', 'on');
		await expect.poll(() => said(app, '2:61'), { timeout: 40_000 }).toBeGreaterThan(3);
		await later(280);
		await app.wait(2500);
		await expect(ear, 'reckoned from the last word').toHaveAttribute('data-ear', 'on');
		await page.evaluate(() =>
			(window as unknown as { tracks: MediaStreamTrack[] }).tracks.map((x) => (x.enabled = false)),
		);
		await app.wait(4000); // what was said last is still heard
		await later(301);
		await expect(ear).toHaveAttribute('data-ear', '');
		await expect(app.tip()).toContainText('no recitation for 5 minutes');
		expect(await app.tones(), 'and it is heard').toMatch(/523 349$/);
		const told = await page.evaluate(() => (window as unknown as { told: boolean[] }).told);
		expect(told.at(-1), 'the app lets the phone sleep').toBe(false);
		await page.close();
	},
);

base('locked in the Android app: the page turns', async () => {
	const app = new App(await browser.newPage());
	const { page } = app;
	await page.goto('/privacy/');
	await page.evaluate(() => localStorage.clear());
	await app.microphone('tests/audio/turn.wav');
	await lockable(page, true);
	await app.open({ lang: 'en' });
	await app.choose('review');
	for (let i = 0; i < 3; i++) await app.plus();
	await app.listen();
	await lock(page);
	await expect.poll(() => said(app, '2:62', 10), { timeout: 60_000 }).toBeGreaterThan(3);
	expect(await app.pageNumber()).toBe(10);
	await page.close();
});

base('locked in a browser: it stops', async () => {
	const app = new App(await browser.newPage());
	const { page } = app;
	await page.goto('/privacy/');
	await page.evaluate(() => localStorage.clear());
	await app.microphone('tests/audio/turn.wav');
	await lockable(page, false);
	await app.open({ lang: 'en' });
	await app.choose('review');
	await app.listen();
	await lock(page);
	await expect(page.locator('[data-ear]')).toHaveAttribute('data-ear', '');
	await page.close();
});

base('with no recording to be had, the ping has to do', async () => {
	const app = new App(await browser.newPage());
	const { page } = app;
	await page.goto('/privacy/');
	await page.evaluate(async () => {
		localStorage.clear();
		for (const x of await caches.keys()) await caches.delete(x);
	});
	await page.route('https://everyayah.com/**', (r) => r.abort());
	await app.microphone('tests/audio/slips.wav', { at: 17.4, long: 5 });
	await app.hearTones();
	await app.open({ lang: 'en', cues: 'reciter' });
	await app.choose('review');
	await app.plus();
	await app.listen();
	await expect.poll(() => app.tones(), { timeout: 60_000 }).toContain('440 440');
	await expect.poll(() => said(app, '2:60'), { timeout: 30_000 }).toBeGreaterThan(6);
	await expect(page.locator('#playing')).toHaveCount(0);
	await expect(app.tip()).toBeHidden();
	await expect(page.locator('[data-ear]')).toHaveAttribute('data-ear', 'on');
	await page.close();
});

base('the qari is not taken for the reader', async () => {
	const app = new App(await browser.newPage());
	const { page } = app;
	await page.goto('/privacy/');
	await page.evaluate(() => localStorage.clear()); // the test before went on to another page
	await akhdar(page);
	await app.microphone('tests/audio/slips.wav');
	await loudspeaker(page);
	await app.open({ lang: 'en' });
	await app.choose('review');
	await app.plus();
	await app.listen();
	await expect.poll(() => app.flags(), { timeout: 60_000 }).toEqual(['2:59/2']);
	await pace(page, 0);
	await app.wait(2500);
	const before = await said(app, '2:60');
	await app.word('2:59', 2).click();
	await page.click('[data-r=qari]');
	await expect.poll(() => page.evaluate(() => (window as unknown as { heard: number }).heard)).toBe(1);
	await app.wait(700); // what the reader was saying dies away
	let loudest = 0;
	for (let i = 0; i < 40; i++) {
		loudest = Math.max(
			loudest,
			Number(await page.locator('[data-ear]').evaluate((e) => e.style.getPropertyValue('--lv'))),
		);
		await app.wait(100);
	}
	expect(loudest, 'the listener is given silence').toBeLessThan(0.05);
	expect(await said(app, '2:60'), 'nothing is recited meanwhile').toBe(before);
	expect(await app.flags(), 'and he does not put it right for the reader').toEqual(['2:59/2']);
	await expect(page.locator('[data-ear]')).toHaveAttribute('data-ear', 'on');
	await pace(page, 1);
	await expect
		.poll(() => said(app, '2:60'), { message: 'then the reader is followed again', timeout: 30_000 })
		.toBeGreaterThan(before + 6);
	await page.close();
});

base('stopping while it is getting ready, listening again, and when the mode changes', async () => {
	const app = new App(await browser.newPage());
	await app.microphone('tests/audio/slips.wav');
	await app.open({ lang: 'en' });
	await app.choose('review');
	const ear = app.page.locator('[data-ear]');
	await ear.click();
	await app.wait(30);
	await ear.click();
	await app.wait(1500);
	await expect(ear).toHaveAttribute('data-ear', '');
	await app.listen();
	await app.choose('test');
	await expect(app.bar()).toBeHidden();
	expect(await app.page.locator('.w.mask').count()).toBeGreaterThan(0);
	await app.choose('review');
	await expect(ear).toHaveAttribute('data-ear', '');
	await app.listen();
	await expect(ear).toHaveAttribute('data-ear', 'on');
	await app.page.close();
});

base('through a real capture device', async () => {
	await browser.close(); // Chromium plays the recording into its own fake microphone
	await start(
		'--use-fake-ui-for-media-stream',
		'--use-fake-device-for-media-stream',
		`--use-file-for-fake-audio-capture=${process.cwd()}/tests/audio/slips.wav%noloop`,
	);
	const app = new App(await browser.newPage());
	await app.open({ lang: 'en' });
	await app.choose('review');
	await app.plus();
	const ear = app.page.locator('[data-ear]');
	await ear.click();
	await expect(ear).toHaveAttribute('data-ear', 'on', { timeout: 25_000 });
	await expect.poll(() => said(app, '2:59'), { timeout: 25_000 }).toBeGreaterThan(3);
	await app.plus();
	expect(await app.count('.w[data-k="2:59"].hid'), '+ still works').toBe(0);
	await expect(ear).toHaveAttribute('data-ear', 'on');
	await app.page.click('#bar [data-s="0"]');
	await expect(app.bar()).toBeHidden();
	await app.choose('review');
	await expect(ear, 'the microphone is off when it is opened again').toHaveAttribute('data-ear', '');
});

// 78:6, 7, 9 and 10, a silence in which the qari may speak, and then 78:8, 9 and 10
base.describe('an ayah passed over', () => {
	base.skip(!existsSync('tests/audio/passed.wav'), 'no such recording in tests/audio');
	const begin = async (prefs: object) => {
		const app = new App(await browser.newPage());
		await app.page.goto('/privacy/');
		await app.page.evaluate(() => localStorage.clear());
		await akhdar(app.page);
		await app.microphone('tests/audio/passed.wav');
		await loudspeaker(app.page);
		await app.hearTones();
		await app.open({ lang: 'en', cues: 'reciter', page: 582, ...prefs }, undefined, '78:6');
		return app;
	};
	const heard = (app: App) => app.page.evaluate(() => (window as unknown as { heard: number }).heard);
	const wait = { timeout: 40_000 };

	base('in murājaʿah the page goes back to it, and the qari says how it begins', async () => {
		const app = await begin({});
		await app.choose('review');
		for (let i = 0; i < 5; i++) await app.plus();
		await app.listen();
		await expect.poll(() => app.flags(), wait).toEqual(['78:8/0', '78:8/1']);
		await expect(app.tip()).toContainText('You passed over part of');
		await expect.poll(() => heard(app), { timeout: 15_000 }).toBe(1);
		expect(await app.tones()).toContain('330 330 330');
		await expect.poll(() => app.flags(), { ...wait, message: 'said after all' }).toEqual([]);
		expect(await app.pageNumber()).toBe(582);
		await app.page.close();
	});

	base('a sitting in Voice mode is over only once it has been said', async () => {
		const range = { unit: 'sura', from: 78, to: 78, a0: 6, a1: 10 };
		const app = await begin({ voice: { act: 'drill', ...range, count: 5, len: 5, lenUnit: 'ayah' } });
		const { page } = app;
		await app.choose('voice');
		await page.locator('#voice .v-go').click();
		await expect(page.locator('#voice .status')).toHaveText('Listening to you', { timeout: 25_000 });
		await page.evaluate(() => (window as unknown as { play(): void }).play());
		await expect.poll(() => heard(app), wait).toBe(1);
		await expect(page.locator('#voice .place')).toContainText('8');
		await expect(page.locator('#voice .scroll'), 'not over yet').toHaveCount(0);
		await expect(page.locator('#voice .scroll'), 'and over at last').toHaveCount(1, { timeout: 50_000 });
		await page.close();
	});
});
