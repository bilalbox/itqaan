// Voice mode in the browser: strip names in three languages, setup sentence & searchable range picker, remembered settings,
// Listen playback through a range (including basmala, prev/next, pause, stop, close, missing recording), hidden browser page
// stopping listening, Android Shell contract, and hiding listening activities when no key is configured.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { type App, EVERY, expect, phone, test } from './app.ts';

test.use({ ...phone, serviceWorkers: 'block' });

/** Stands in for EveryAyah: silent WAV recordings of a chosen duration. */
async function everyAyah(app: App, seconds: (file: string) => number) {
	const asked: string[] = [];
	await app.page.context().route(EVERY, async (r) => {
		const file = r.request().url().split('/data/')[1];
		asked.push(file);
		const n = Math.round(seconds(file) * 8000);
		const wav = Buffer.alloc(44 + n, 128);
		wav.write('RIFF', 0);
		wav.writeUInt32LE(36 + n, 4);
		wav.write('WAVEfmt ', 8);
		for (const [at, v] of [
			[16, 16],
			[24, 8000],
			[28, 8000],
		])
			wav.writeUInt32LE(v, at);
		for (const [at, v] of [
			[20, 1],
			[22, 1],
			[32, 1],
			[34, 8],
		])
			wav.writeUInt16LE(v, at);
		wav.write('data', 36);
		wav.writeUInt32LE(n, 40);
		await r.fulfill({ body: wav, contentType: 'audio/wav', headers: { 'access-control-allow-origin': '*' } });
	});
	return asked;
}

test('the strip shows Voice mode in Arabic, English, and Indonesian, and Close returns to the same page', async ({
	app,
	page,
}) => {
	for (const [lang, label] of [
		['ar', 'بالصوت'],
		['en', 'Voice mode'],
		['id', 'Mode suara'],
	] as const) {
		await page.addInitScript(
			(p) => {
				localStorage.itqaan = JSON.stringify(p);
			},
			{ page: 9, held: true, lang },
		);
		await page.goto('/');
		await app.ready('2:58');
		const { width, height } = page.viewportSize()!;
		await page.mouse.click(width / 2, height - 22);
		await expect(page.locator('#strip [data-a=voice]')).toHaveText(label);
		await page.click('#strip [data-a=voice]');
		await expect(page.locator('#voice')).toBeVisible();
		await page.locator('#voice .v-close').click();
		await expect(page.locator('#voice')).toHaveCount(0);
		expect(await app.pageNumber()).toBe(9);
	}
});

test('first visit opens on the juz of the open page, range picker searches mid-page surahs, unit switch preserves stretch, and settings are remembered', async ({
	app,
	page,
}) => {
	await app.open({ lang: 'en', page: 582 }, undefined, '78:1');
	await app.choose('voice');
	// Page 582 is the start of Juz 30
	await expect(page.locator('#voice .restate')).toContainText('Juzʾ 30');
	await expect(page.locator('#voice .restate')).toContainText('Page 582–604');

	// Switch unit from juz to page: preserves 582–604
	await page.locator('#voice select[aria-label="Range"]').selectOption('page');
	await expect(page.locator('#voice [data-pick="from"]')).toHaveText('582');
	await expect(page.locator('#voice [data-pick="to"]')).toHaveText('604');

	// Open chooser, search for a surah that starts mid-page (Al-Qadr starts mid-page 598)
	await page.locator('#voice [data-pick="from"]').click();
	const dialog = page.locator('dialog.vpick');
	await expect(dialog).toBeVisible();
	await dialog.locator('input[type="search"]').fill('qadr');
	await expect(dialog.locator('ul li button')).toContainText(['Page 598']);
	// Escape closes chooser without choosing
	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
	await expect(page.locator('#voice [data-pick="from"]')).toHaveText('582');

	// Pick page 598 to 598, switch to surah & ayah, pick a mid-surah range, choose Husary, and switch activity to Ask me
	await page.locator('#voice [data-pick="from"]').click();
	await page.locator('dialog.vpick input[type="search"]').fill('598');
	await page.locator('dialog.vpick ul li button').first().click();
	await page.locator('#voice [data-pick="to"]').click();
	await page.locator('dialog.vpick input[type="search"]').fill('598');
	await page.locator('dialog.vpick ul li button').first().click();

	await page.locator('#voice select[aria-label="Range"]').selectOption('sura');
	await page.locator('#voice select[aria-label="Reciter"]').selectOption('husary');
	await page.locator('#voice select[aria-label="What"]').selectOption('ask');
	await page.locator('#voice select[aria-label="Questions"]').selectOption('7');
	await page.locator('#voice select[aria-label="Recite for each"]').selectOption('2 page');

	// App's single qari setting is updated too
	expect((await app.prefs()).qari).toBe('husary');

	// Reload and reopen Voice mode: remembers activity, range, qari, and question settings
	await page.reload();
	await app.ready('78:1');
	await app.choose('voice');
	await expect(page.locator('#voice select[aria-label="What"]')).toHaveValue('ask');
	await expect(page.locator('#voice select[aria-label="Range"]')).toHaveValue('sura');
	await expect(page.locator('#voice select[aria-label="Questions"]')).toHaveValue('7');
	await expect(page.locator('#voice select[aria-label="Recite for each"]')).toHaveValue('2 page');
	await expect(page.locator('#voice select[aria-label="Reciter"]')).toHaveValue('husary');
});

test('Listen plays the qari through a range with basmala, prev/next stay inside range, Stop returns to setup, and end returns to setup @every', async ({
	app,
	page,
}) => {
	const asked = await everyAyah(app, () => 0.35);
	await app.open({ lang: 'en', page: 604 }, undefined, '112:1');
	await app.choose('voice');
	// Choose surah 113:4 to 114:2 (crosses into surah 114 -> basmala should play!)
	await page.locator('#voice select[aria-label="Range"]').selectOption('sura');
	await page.locator('#voice [data-pick="from"]').click();
	await page.locator('dialog.vpick input[type="search"]').fill('113');
	await page.locator('dialog.vpick ul li button').first().click();
	await page.locator('#voice [data-pick="a0"]').click();
	await page.locator('dialog.vpick input[type="search"]').fill('4');
	await page.locator('dialog.vpick ul li button').first().click();
	await page.locator('#voice [data-pick="to"]').click();
	await page.locator('dialog.vpick input[type="search"]').fill('114');
	await page.locator('dialog.vpick ul li button').first().click();
	await page.locator('#voice [data-pick="a1"]').click();
	await page.locator('dialog.vpick input[type="search"]').fill('2');
	await page.locator('dialog.vpick ul li button').first().click();

	await page.locator('#voice .v-go').click();
	await expect(page.locator('#voice .status')).toHaveText('Reciting');
	// Plays through 113:4, 113:5, basmala 1:1, 114:1, 114:2 and returns to setup
	await expect(page.locator('#voice .v-go')).toBeVisible({ timeout: 15_000 });
	expect(asked).toContain('Ibrahim_Akhdar_32kbps/113004.mp3');
	expect(asked).toContain('Ibrahim_Akhdar_32kbps/001001.mp3');
	expect(asked).toContain('Ibrahim_Akhdar_32kbps/114002.mp3');
	expect(asked).not.toContain('Ibrahim_Akhdar_32kbps/114003.mp3');

	// Now use longer recordings to verify prev/next clamping, pause/resume, Stop -> setup, and Close -> mushaf
	await page.context().unroute(EVERY);
	await everyAyah(app, () => 15);
	await page.locator('#voice .v-go').click();
	await expect(page.locator('#voice .place')).toContainText('4');
	// Previous at start stays at 113:4
	await page.getByRole('button', { name: 'Previous ayah' }).click();
	await expect(page.locator('#voice .place')).toContainText('4');
	// Next moves to 113:5
	await page.getByRole('button', { name: 'Next ayah' }).click();
	await expect(page.locator('#voice .place')).toContainText('5');
	// Whole screen pauses and resumes
	await page.locator('#voice .whole').click();
	await expect(page.locator('#voice .status')).toHaveText('Paused');
	await page.locator('#voice .whole').click();
	await expect(page.locator('#voice .status')).toHaveText('Reciting');
	// Stop returns to setup
	await page.getByRole('button', { name: 'Stop' }).click();
	await expect(page.locator('#voice .v-go')).toBeVisible();
	// Play again and Close returns to mushaf page 604
	await page.locator('#voice .v-go').click();
	await page.locator('#voice .v-close').click();
	await expect(page.locator('#voice')).toHaveCount(0);
	expect(await app.pageNumber()).toBe(604);
});

test('Listen goes at the speed chosen, at once and for every ayah after, and it is remembered @every', async ({
	app,
	page,
}) => {
	await everyAyah(app, (file) => (file.endsWith('001001.mp3') ? 4 : 15));
	await page.addInitScript(() => {
		const { play } = HTMLMediaElement.prototype;
		HTMLMediaElement.prototype.play = function () {
			if (this.src.startsWith('blob:')) Object.assign(window, { player: this });
			return play.call(this);
		};
	});
	const player = () =>
		page.evaluate(() => {
			const { player } = window as unknown as { player?: HTMLAudioElement };
			return player && [player.playbackRate, player.preservesPitch, player.paused];
		});
	const speed = (x: number) => page.locator(`#voice [name=speed][value="${x}"]`);
	await app.open({ lang: 'en', page: 9 });
	await app.choose('voice');
	await page.locator('#voice select[aria-label="Range"]').selectOption('page');
	await page.locator('#voice .v-go').click();
	await expect(page.locator('#voice .speeds label')).toHaveText(['0.5×', '0.75×', '1×', '1.25×', '1.5×']);
	await expect(speed(1)).toBeChecked();
	await expect.poll(player).toEqual([1, true, false]);
	const at = await page.locator('#voice .place').textContent();
	await speed(1.5).check();
	expect(await player(), 'at once, at the same pitch, without pausing').toEqual([1.5, true, false]);
	await expect(page.locator('#voice .place'), 'the next ayah').not.toHaveText(at!, { timeout: 8000 });
	await expect.poll(player).toEqual([1.5, true, false]);

	await page.locator('#voice .whole').click({ position: { x: 195, y: 200 } });
	await speed(0.5).check();
	await expect(page.locator('#voice .status'), 'choosing while paused does not go on').toHaveText('Paused');
	await page.locator('#voice .whole').click({ position: { x: 195, y: 200 } });
	await expect.poll(player).toEqual([0.5, true, false]);
	expect(await app.prefs()).toMatchObject({ speed: 0.5 });
	if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/speed-en.png` });

	await page.locator('#voice .v-close').click();
	await page.reload();
	await app.ready();
	await app.choose('voice');
	await page.locator('#voice .v-go').click();
	await expect(speed(0.5)).toBeChecked();
	await expect.poll(player).toEqual([0.5, true, false]);
	await page.locator('#voice .v-close').click();
});

test('a missing qari recording stops Listen and says so', async ({ app, page }) => {
	await page.context().route(EVERY, (r) => r.abort());
	await app.open({ lang: 'en', page: 9 });
	await app.choose('voice');
	await page.locator('#voice .v-go').click();
	await expect(app.tip()).toHaveText('The recitation couldn’t play. Check your connection.');
	await expect(page.locator('#voice .v-go')).toBeVisible();
});

test('Listen paused before the recording has arrived goes on when asked to @every', async ({ app, page }) => {
	let arrive = () => {};
	const held = new Promise<void>((ok) => (arrive = ok));
	await everyAyah(app, () => 15);
	await page.context().route(EVERY, async (r) => {
		await held;
		await r.fallback();
	});
	await app.open({ lang: 'en', page: 9 });
	await app.choose('voice');
	await page.locator('#voice .v-go').click();
	await page.locator('#voice .whole').click();
	await expect(page.locator('#voice .status')).toHaveText('Paused');
	await page.evaluate(() => {
		const { play } = HTMLMediaElement.prototype;
		HTMLMediaElement.prototype.play = function () {
			if (this.src.startsWith('blob:')) Object.assign(window, { heard: true });
			return play.call(this);
		};
	});
	await page.locator('#voice .whole').click();
	arrive();
	await page.waitForFunction(() => (window as unknown as { heard?: boolean }).heard);
	await expect(page.locator('#voice .status')).toHaveText('Reciting');
});

test('hidden browser page stops Hear me recite, and Android Shell receives pocket controls and stop', async ({
	app,
	page,
}) => {
	const p9 = JSON.parse(readFileSync('public/data/p9.json', 'utf8')) as {
		v: Record<string, { w: unknown[] }>;
	};
	const lengths = Object.fromEntries(Object.entries(p9.v).map(([k, v]) => [k, v.w.length]));
	const fakeSdk = `
		const LENGTHS = ${JSON.stringify(lengths)};
		window.QuranLab = {
			TajweedClient: {
				async create() {
					return {
						sharing: { isAvailable: false },
						async prefetch() {},
						async model() {
							return {
								calibration: { text: '{}' },
								reference: {
									async fetch() {},
									async words(s, a) {
										const n = LENGTHS[s + ':' + a] ?? 10;
										return Array.from({ length: n }, () => ({
											units: [2, 31],
											stoppableAfter: true,
											forms: [{ start: 'wasl', end: 'wasl', mode: 'plain', units: [2, 31] }],
										}));
									},
								},
								tokens: { name: () => 'ب' },
								defaultContext: 'c16_l64',
								session() {
									return {
										push() {},
										chunks: { async *[Symbol.asyncIterator]() {} },
										async finish() { return { get: () => null }; },
										async cancel() {},
										reportRecited() {},
									};
								},
							};
						},
					};
				},
			},
		};
	`;
	await page.route(/quranlab\.ai/, (r) =>
		r.fulfill({ body: fakeSdk, contentType: 'application/javascript' }),
	);
	await page.addInitScript(() => {
		const stopped: boolean[] = [];
		Object.assign(window, { stopped });
		navigator.mediaDevices.getUserMedia = async () => {
			const stream = new AudioContext().createMediaStreamDestination().stream;
			for (const t of stream.getTracks()) {
				const orig = t.stop.bind(t);
				t.stop = () => {
					stopped.push(true);
					return orig();
				};
			}
			return stream;
		};
	});

	// 1. Plain browser: hiding the page stops listening
	await app.open({
		lang: 'en',
		page: 9,
		voice: { act: 'drill', unit: 'page', from: 9, to: 9, a0: 1, a1: 1, count: 5, len: 5, lenUnit: 'ayah' },
	});
	await app.choose('voice');
	await page.locator('#voice .v-go').click();
	await expect(page.locator('#voice .status')).toHaveText('Listening to you');
	await page.evaluate(() => {
		Object.defineProperty(document, 'hidden', { value: true, configurable: true });
		document.dispatchEvent(new Event('visibilitychange'));
	});
	await expect(page.locator('#voice .status')).toHaveText('Paused');
	expect(
		await page.evaluate(() => (window as unknown as { stopped: boolean[] }).stopped.length),
	).toBeGreaterThan(0);

	// 2. Android wrapper: Shell receives listening(true), controls(...), and itqaan-stop finishes cleanly
	await page.addInitScript(() => {
		const shellLog: unknown[][] = [];
		Object.assign(window, {
			shellLog,
			Shell: {
				listening: (on: boolean) => {
					shellLog.push(['listening', on]);
					return on;
				},
				controls: (...args: unknown[]) => shellLog.push(['controls', ...args]),
			},
		});
	});
	await page.goto('/');
	await app.ready('2:58');
	await app.choose('voice');
	await page.locator('#voice .v-go').click();
	await expect(page.locator('#voice .status')).toHaveText('Listening to you');
	const logBefore = await page.evaluate(() => (window as unknown as { shellLog: unknown[][] }).shellLog);
	expect(logBefore).toContainEqual(['listening', true]);
	expect(logBefore.some((x) => x[0] === 'controls' && String(x[1]).includes('58'))).toBe(true);

	// Paused from the lock screen: the service and its controls stay, to go on without unlocking
	await page.evaluate(() => dispatchEvent(new Event('itqaan-toggle')));
	await expect(page.locator('#voice .status')).toHaveText('Paused');
	const logPaused = await page.evaluate(() => (window as unknown as { shellLog: unknown[][] }).shellLog);
	expect(logPaused.at(-1)).toMatchObject({ 0: 'controls', 3: true, 6: 'Go on' });
	await page.evaluate(() => dispatchEvent(new Event('itqaan-toggle')));
	await expect(page.locator('#voice .status')).toHaveText('Listening to you');

	await page.evaluate(() => dispatchEvent(new Event('itqaan-stop')));
	await expect(page.locator('#voice .fine')).toContainText('Review with your teacher');
	const logAfter = await page.evaluate(() => (window as unknown as { shellLog: unknown[][] }).shellLog);
	expect(logAfter.at(-1)).toEqual(['listening', false]);
});

test('without a listening key, Listen is offered and Hear me recite and Ask me are hidden', async ({
	page,
}) => {
	const port = await new Promise<number>((ok, no) => {
		const s = createServer();
		s.once('error', no);
		s.listen(0, '127.0.0.1', () => {
			const addr = s.address() as { port: number };
			s.close(() => ok(addr.port));
		});
	});
	const child = spawn(
		'pnpm',
		['exec', 'vite', '--mode', 'nokey', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
		{
			env: { ...process.env, VITE_QURANLAB_KEY: '' },
			stdio: 'ignore',
		},
	);
	try {
		const url = `http://127.0.0.1:${port}/`;
		for (let i = 0; i < 60; i++) {
			try {
				const r = await fetch(url);
				if (r.ok) break;
			} catch {}
			await new Promise((r) => setTimeout(r, 200));
		}
		await page.addInitScript(() => {
			localStorage.itqaan = JSON.stringify({
				page: 9,
				held: true,
				lang: 'en',
				voice: {
					act: 'drill',
					unit: 'page',
					from: 9,
					to: 9,
					a0: 1,
					a1: 1,
					count: 5,
					len: 5,
					lenUnit: 'ayah',
				},
			});
		});
		await page.goto(url);
		await page.waitForSelector('.w[data-k="2:58"]', { timeout: 20_000 });
		await page.waitForTimeout(300);
		const { width, height } = page.viewportSize()!;
		await page.mouse.click(width / 2, height - 22);
		await page.click('#strip [data-a=voice]');
		await expect(page.locator('#voice')).toBeVisible();
		const opts = await page.locator('#voice select[aria-label="What"] option').allTextContents();
		expect(opts).toEqual(['Play me']);
		await expect(page.locator('#voice')).not.toContainText('Hear me recite');
		await expect(page.locator('#voice')).not.toContainText('Ask me');
	} finally {
		child.kill('SIGTERM');
	}
});

test('back leads out of Voice mode to the mushaf, and from there home @every', async ({ app, page }) => {
	await everyAyah(app, () => 15);
	await app.open({ lang: 'en', home: false });
	await app.choose('voice');
	await page.locator('#voice .v-go').click();
	await expect(page.locator('#voice .status')).toHaveText('Reciting');
	await page.goBack();
	await expect(page.locator('#voice')).toHaveCount(0);
	await expect(page.locator('#find'), 'not past the mushaf').toBeHidden();
	expect(await app.pageNumber()).toBe(9);

	// closed by its own button it leaves nothing behind to go back through
	await app.choose('voice');
	await page.locator('#voice .v-close').click();
	await expect(page.locator('#voice')).toHaveCount(0);
	await page.waitForFunction(() => history.state.place === 'mushaf');
	await page.goBack();
	await expect(page.locator('#find')).toBeVisible();
	await page.goForward();
	await expect(page.locator('#find')).toBeHidden();

	// with the range picker open, and loaded again
	await app.choose('voice');
	await page.locator('#voice [data-pick="from"]').click();
	await page.goBack();
	await expect(page.locator('#voice')).toHaveCount(0);
	await app.choose('voice');
	await expect(page.locator('dialog.vpick')).toHaveCount(0);
	await page.reload();
	await app.ready();
	await page.waitForFunction(() => history.state.place === 'mushaf');
	await expect(page.locator('#voice')).toHaveCount(0);
	await expect(page.locator('#find')).toBeHidden();
});
