// The vowel check with Quran Lab's real model. It downloads 55 MB from them once and counts as use of the development key, so
// it runs only when asked for: ITQAAN_VOWELS=1 pnpm e2e vowels
import { existsSync } from 'node:fs';
import { test as base, chromium, type Page } from '@playwright/test';
import { App, expect } from './app.ts';

base.skip(!process.env.ITQAAN_VOWELS, 'set ITQAAN_VOWELS=1');
base.skip(!existsSync('tests/audio/vowel.wav'), 'no recordings in tests/audio');
const DEV = 'http://localhost:4180/'; // only the dev server has the development key

base('off until switched on; then a changed vowel is pointed out, and a correct ayah is not', async () => {
	base.setTimeout(100_000);
	const browser = await chromium.launchPersistentContext('node_modules/.cache/itqaan-vowels', {
		args: ['--autoplay-policy=no-user-gesture-required'],
		viewport: { width: 390, height: 844 },
		baseURL: DEV,
	});
	const lab = (page: Page) =>
		page.evaluate(async () => {
			const at = '/src/listen/lab.svelte.ts';
			const { lab } = await import(at);
			return { state: lab.state as string, checked: lab.checked as number };
		});
	const ready = (page: Page) =>
		expect.poll(async () => (await lab(page)).state, { timeout: 60_000 }).toBe('ready');
	const recite = async (file: string) => {
		const app = new App(await browser.newPage());
		await app.microphone(`tests/audio/${file}.wav`);
		await app.open({ lang: 'en', vowels: true });
		await app.choose('review');
		await app.plus();
		await ready(app.page);
		await app.listen();
		return app;
	};
	try {
		const app = new App(await browser.newPage());
		const asked: string[] = [];
		app.page.on('request', (r) => {
			if (/quranlab|tajweedformer/i.test(new URL(r.url()).host)) asked.push(r.url());
		});
		await app.page.goto('/privacy/');
		await app.page.evaluate(() => localStorage.clear()); // left by the last run
		await app.open({ lang: 'en' });
		await app.choose('settings');
		const toggle = app.page.locator('[name=vowels]');
		await expect(toggle).not.toBeChecked();
		expect(asked, 'nothing is asked of Quran Lab before that').toEqual([]);
		await toggle.click();
		await ready(app.page);
		await expect(app.page.locator('#vowels-note')).toContainText('Points out');
		expect((await app.prefs()).vowels).toBe(true);
		await app.page.evaluate(() => localStorage.clear());
		await app.page.close();

		const [changed, correct] = [await recite('vowel'), await recite('vowel-ok')];
		await changed.page.waitForSelector('.w.check', { timeout: 45_000 });
		await changed.wait(400);
		expect(await changed.flags()).toEqual(['2:59/4']);
		expect((await changed.marks())['2:59/4'][0]).toBe(1);
		await changed.page.click('.w.check');
		await expect(changed.chooser()).toContainText('Here it is');
		await changed.page.click('[data-r=fine]');
		await changed.wait(300);
		expect(await changed.flags()).toEqual([]);

		await expect.poll(async () => (await lab(correct.page)).checked, { timeout: 55_000 }).toBeGreaterThan(0);
		expect(await correct.flags()).toEqual([]);
		expect(await correct.count('.w[data-k="2:59"].hid')).toBe(0);
	} finally {
		await browser.close();
	}
});
