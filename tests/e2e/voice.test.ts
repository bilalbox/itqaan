// Voice mode in the browser: strip names in three languages, setup sentence & searchable range picker, remembered settings,
// Listen playback through a range (including basmala, prev/next, pause, stop, close, missing recording), hidden browser page
// stopping listening, Android Shell contract, and hiding listening activities when no key is configured.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { Page } from '@playwright/test';
import { type App, expect, phone, test } from './app.ts';
import { noQaris, qaris, SURAS } from './qaris.ts';

test.use({ ...phone, serviceWorkers: 'block' });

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
	const asked = await qaris(app, () => 0.35);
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
	// Plays through 113:4, 113:5, the basmala, 114:1, 114:2 and returns to setup
	await expect(page.locator('#voice .v-go')).toBeVisible({ timeout: 15_000 });
	expect(asked, 'a recording for each sura, and nothing else').toEqual(['akhdar 113', 'akhdar 114']);

	// Now use longer recordings to verify prev/next clamping, pause/resume, Stop -> setup, and Close -> mushaf
	await page.context().unrouteAll();
	await qaris(app);
	await page.evaluate(() => caches.delete('itqaan-qari-akhdar'));
	await page.reload();
	await app.ready('112:1');
	await app.choose('voice');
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
	await qaris(app, (k) => (k === '1:1' ? 4 : 15));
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

test('Listen in the Android app has a service before it plays, keeps it through a pause, and ends it', async ({
	app,
	page,
}) => {
	await qaris(app);
	await page.addInitScript(() => {
		const shellLog: unknown[][] = [];
		Object.assign(window, {
			shellLog,
			Shell: {
				listening: (on: boolean) => {
					shellLog.push(['listening', on]);
					return on;
				},
				playing: () => shellLog.push(['playing']) > 0,
				controls: (...args: unknown[]) => shellLog.push(['controls', ...args]),
			},
		});
	});
	const log = () => page.evaluate(() => (window as unknown as { shellLog: unknown[][] }).shellLog);
	const press = (what: string) => page.evaluate((e) => dispatchEvent(new Event(e)), `itqaan-${what}`);
	await app.open({ lang: 'en', page: 9 });
	await app.choose('voice');
	await page.locator('#voice .v-go').click();
	await expect(page.locator('#voice .status')).toHaveText('Reciting');
	const names = (await log()).map(([name]) => name);
	expect(names).toContain('controls');
	expect(names.indexOf('playing')).toBeLessThan(names.indexOf('controls'));

	await page.evaluate(() => {
		Object.defineProperty(document, 'hidden', { value: true, configurable: true });
		document.dispatchEvent(new Event('visibilitychange'));
	});
	const place = await page.locator('#voice .place').textContent();
	await press('next');
	await expect(page.locator('#voice .place')).not.toHaveText(place!);
	await expect(page.locator('#voice .status')).toHaveText('Reciting');
	await press('toggle');
	await expect(page.locator('#voice .status')).toHaveText('Paused');
	expect((await log()).at(-1)).toMatchObject({ 0: 'controls', 3: true });
	await press('toggle');
	await expect(page.locator('#voice .status')).toHaveText('Reciting');
	expect((await log()).filter(([name]) => name === 'playing')).toHaveLength(1);
	expect(await log()).not.toContainEqual(['listening', true]);
	await press('stop');
	await expect(page.locator('#voice .v-go')).toBeVisible();
	expect((await log()).at(-1)).toEqual(['listening', false]);
});

test('an Android app that a locked phone cuts off says so once, when Listen begins', async ({
	app,
	page,
}) => {
	await qaris(app);
	await page.addInitScript(() => {
		Object.assign(window, { Shell: { listening: () => false, version: () => '0.2 (7)' } });
	});
	await app.open({ lang: 'en', page: 9 });
	await app.choose('voice');
	await page.locator('#voice .v-go').click();
	await expect(app.tip()).toContainText('update the app');
	await expect(page.locator('#voice .status')).toHaveText('Reciting');
	await page.reload();
	await app.ready();
	await app.choose('voice');
	await page.locator('#voice .v-go').click();
	await expect(page.locator('#voice .status')).toHaveText('Reciting');
	await expect(app.tip()).not.toContainText('update the app');
});

test('a missing qari recording stops Listen and says so', async ({ app, page }) => {
	await noQaris(app);
	await app.open({ lang: 'en', page: 9 });
	await app.choose('voice');
	await page.locator('#voice .v-go').click();
	await expect(app.tip()).toHaveText('The recitation couldn’t play. Check your connection.');
	await expect(page.locator('#voice .v-go')).toBeVisible();
});

test('Listen paused before the recording has arrived goes on when asked to @every', async ({ app, page }) => {
	let arrive = () => {};
	const held = new Promise<void>((ok) => (arrive = ok));
	await qaris(app);
	await page.context().route(SURAS, async (r) => {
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

/** A stand-in for Quran Lab's SDK that hears nothing, and a silent microphone. slow: ms until its model is there. */
async function standIn(page: Page, slow = 0) {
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
							await new Promise((ok) => setTimeout(ok, ${slow}));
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
}

test('while the model loads Voice mode says so, and only then that it listens', async ({ app, page }) => {
	await standIn(page, 1500);
	await app.open({
		lang: 'en',
		page: 9,
		voice: { act: 'drill', unit: 'page', from: 9, to: 9, a0: 1, a1: 1, count: 5, len: 5, lenUnit: 'ayah' },
	});
	await app.choose('voice');
	await page.locator('#voice .v-go').click();
	await expect(page.locator('#voice .status')).toHaveText('Getting ready…');
	await expect(page.locator('#voice .status')).toHaveText('Listening to you');
});

test('after Prompt me the page is said to be repeated, for a reader who has chosen so', async ({
	app,
	page,
}) => {
	await standIn(page);
	await qaris(app, () => 1);
	await app.open({
		lang: 'en',
		page: 9,
		repeat: true,
		voice: { act: 'drill', unit: 'page', from: 9, to: 9, a0: 1, a1: 1, count: 5, len: 5, lenUnit: 'ayah' },
	});
	await app.choose('voice');
	await page.locator('#voice .v-go').click();
	await expect(page.locator('#voice .status')).toHaveText('Listening to you');
	await expect(page.locator('#voice .repeats')).toHaveCount(0);
	await page.getByRole('button', { name: 'Prompt me' }).click();
	await expect(page.locator('#voice .repeats')).toHaveText('You’ll repeat this page');
});

test('hidden browser page stops Hear me recite, and Android Shell receives pocket controls and stop', async ({
	app,
	page,
}) => {
	await standIn(page);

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

test('Prompt me is said from the sura once that is here, and until then from the ayah alone', async ({
	app,
	page,
}) => {
	await standIn(page);
	const asked = await qaris(app, () => 1);
	await app.open({
		lang: 'en',
		page: 9,
		voice: { act: 'drill', unit: 'page', from: 9, to: 9, a0: 1, a1: 1, count: 5, len: 5, lenUnit: 'ayah' },
	});
	await app.hold('2:59', 3);
	const prompted = async () => {
		await page.evaluate(() => {
			const { play } = HTMLMediaElement.prototype;
			Object.assign(window, { from: null });
			HTMLMediaElement.prototype.play = function () {
				if (this.src.startsWith('blob:')) Object.assign(window, { from: this.currentTime });
				return play.call(this);
			};
		});
		await app.choose('voice');
		await page.locator('#voice .v-go').click();
		await expect(page.locator('#voice .status')).toHaveText('Listening to you');
		await page.getByRole('button', { name: 'Prompt me' }).click();
		await expect
			.poll(() => page.evaluate(() => (window as unknown as { from: number | null }).from))
			.not.toBeNull();
		const from = await page.evaluate(() => (window as unknown as { from: number }).from);
		await page.locator('#voice .v-close').click();
		return from;
	};
	await app.escape();
	expect(await prompted()).toBeLessThan(1);
	expect(asked).toEqual(['002058']);
	await app.hold('2:59', 3);
	await page.locator('.play').click();
	await expect.poll(() => asked).toContain('akhdar 002');
	await expect(page.locator('.w.said').first()).toBeVisible();
	await page.click('#playing');
	const n = asked.length;
	expect(await prompted(), 'the basmala and 57 ayat before it').toBeGreaterThan(57);
	expect(asked).toHaveLength(n);
});

test('back leads out of Voice mode to the mushaf, and from there home @every', async ({ app, page }) => {
	await qaris(app);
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

/** What is drawn around the element in focus, and what it would be cut off by. */
const ring = (page: App['page']) =>
	page.evaluate(() => {
		const e = document.activeElement as HTMLElement;
		const css = getComputedStyle(e);
		const by = Number.parseFloat(css.outlineOffset) + Number.parseFloat(css.outlineWidth);
		const r = e.getBoundingClientRect();
		const cut: string[] = [];
		for (let a = e.parentElement; a; a = a.parentElement) {
			const c = getComputedStyle(a);
			if (c.overflowX === 'visible' && c.contentVisibility !== 'auto') continue;
			const q = a.getBoundingClientRect();
			if (r.left - by < q.left - 0.5 || r.right + by > q.right + 0.5) cut.push(a.className || a.tagName);
		}
		const painted = document.createElement('canvas').getContext('2d')!;
		const light = (colour: string) => {
			painted.fillStyle = colour;
			painted.fillRect(0, 0, 1, 1);
			const [r, g, b] = [...painted.getImageData(0, 0, 1, 1).data].map((x) =>
				x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4,
			);
			return 0.2126 * r + 0.7152 * g + 0.0722 * b;
		};
		const [a, b] = [
			light(css.outlineColor),
			light(getComputedStyle(document.getElementById('voice')!).backgroundColor),
		];
		return {
			seen: e.matches(':focus-visible') && css.outlineStyle === 'solid',
			cut,
			contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
		};
	});
const SURAH = {
	act: 'listen',
	unit: 'sura',
	from: 8,
	to: 8,
	a0: 1,
	a1: 40,
	count: 5,
	len: 5,
	lenUnit: 'ayah',
};

test('what is drawn around a choice in focus is whole, wherever it stands in its line @every', async ({
	app,
	page,
}) => {
	for (const lang of ['en', 'ar'] as const) {
		await page.addInitScript(
			(p) => {
				localStorage.itqaan = JSON.stringify(p);
			},
			{ page: 9, held: true, lang, voice: SURAH },
		);
		await page.goto('/');
		await app.ready();
		await app.choose('voice');
		await page.keyboard.press('Tab'); // Firefox shows the focus only to whoever goes by keyboard
		const choices = page.locator('#voice .say select');
		for (let i = 0; i < (await choices.count()); i++) {
			await choices.nth(i).focus();
			expect(await ring(page), `${lang}, choice ${i}`).toMatchObject({ seen: true, cut: [] });
		}
		await page.locator('#voice [data-pick="from"]').click();
		await page.keyboard.press('Tab');
		await page.locator('dialog.vpick li button').nth(3).focus();
		expect(await ring(page), `${lang}, a row of the picker`).toMatchObject({ seen: true, cut: [] });
		await page.keyboard.press('Escape');
		await page.locator('#voice .v-close').click();
	}
});

test('the focus is seen on every colour, goes into Voice mode, and comes back from the range picker', async ({
	app,
	page,
}) => {
	await qaris(app);
	await app.open({ lang: 'en', theme: 'light', voice: SURAH });
	await app.choose('voice');
	await expect(page.getByRole('dialog', { name: 'Voice mode' })).toBeFocused();
	const from = page.getByRole('button', { name: 'From: Al-Anfāl' });
	for (const how of ['Escape', 'Enter']) {
		await from.focus();
		await page.keyboard.press('Enter');
		await expect(page.locator('dialog.vpick input')).toBeFocused();
		if (how === 'Enter') {
			await page.keyboard.type('anfal');
			await page.locator('dialog.vpick li button').first().focus();
		}
		await page.keyboard.press(how);
		await expect(page.locator('dialog.vpick')).toHaveCount(0);
		await expect(from, how).toBeFocused();
	}
	await expect(page.getByRole('button', { name: 'to: Ayah' })).toBeVisible();

	const edge = () => page.locator('meta[name=theme-color]').getAttribute('content');
	expect(await edge()).toBe('#fffdf6');
	await page.locator('#voice .v-go').press('Enter');
	await expect(page.locator('#voice .status')).toHaveText('Reciting');
	await expect(page.locator('#voice'), 'the button that was pressed is gone').toBeFocused();
	await expect(page.locator('#voice')).toHaveCSS('background-color', 'rgb(67, 71, 168)');
	expect(await edge()).toBe('#4347a8');
	await page.getByRole('button', { name: 'Next ayah' }).focus();
	const { seen, contrast } = await ring(page);
	expect(seen).toBe(true);
	expect(contrast).toBeGreaterThan(3);
	await page.locator('#voice .whole').press('Enter');
	await expect(page.locator('#voice [role=status]')).toHaveText('Paused');
	await page.locator('#voice .v-close').click();
	expect(await edge()).toBe('#fffdf6');
});

test('the count and the words around it have room, on small screens, on their side and with large text', async ({
	app,
	page,
}) => {
	// the microphone is never given: the sitting stays as it begins
	await page.route(/quranlab\.ai/, () => {});
	await page.addInitScript(() => {
		navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
	});
	await app.open({ lang: 'en', voice: { ...SURAH, act: 'drill', unit: 'all', from: 1, to: 1, a1: 1 } });
	await app.choose('voice');
	await page.locator('#voice .v-go').click();
	await expect(page.locator('#voice .tally')).toHaveText('6236');
	for (const [width, height, text] of [
		[390, 844, 16],
		[320, 568, 16],
		[844, 390, 16],
		[390, 844, 32],
	]) {
		await page.setViewportSize({ width, height });
		await page.evaluate((px) => {
			document.documentElement.style.fontSize = `${px}px`;
		}, text);
		const wrong = await page.evaluate(() => {
			const box = (e: Element) => {
				const r = document.createRange();
				r.selectNodeContents(e);
				return r.getBoundingClientRect();
			};
			const words = [
				...document.querySelectorAll('#voice .see :is(.status, .tally span, .unit, .place, .marks)'),
			];
			const keys = [...document.querySelectorAll('#voice :is(.keys, .last) button')];
			return words.flatMap((w) => {
				const a = box(w);
				const over = keys.some((k) => {
					const b = k.getBoundingClientRect();
					return a.left < b.right && b.left < a.right && a.top < b.bottom - 1 && b.top < a.bottom - 1;
				});
				return a.left < 0 || a.right > innerWidth || a.top < 0 || over ? [w.textContent] : [];
			});
		});
		expect(wrong, `${width} by ${height}, text of ${text}px`).toEqual([]);
	}
	// how long to hold is told with less motion too
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.locator('#voice .end').dispatchEvent('pointerdown');
	await expect(page.locator('#voice .end')).toHaveCSS('transition-duration', '0.8s');
	await page.locator('#voice .end').dispatchEvent('pointercancel');
});
