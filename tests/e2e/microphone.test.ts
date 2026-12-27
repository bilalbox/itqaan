// Listening as far as it goes without the model: this build has no key that works. The rest is in listen.test.ts.
import { type App, expect, phone, test } from './app.ts';

test.use({ ...phone, serviceWorkers: 'block' }); // or it would ask in the page's place, unseen
const LAB = /quranlab\.ai/;
const silent = (app: App) =>
	app.page.addInitScript(() => {
		navigator.mediaDevices.getUserMedia = async () =>
			new AudioContext().createMediaStreamDestination().stream;
	});

test('Quran Lab is asked for nothing before the first listening', async ({ app, page }) => {
	const asked: string[] = [];
	await page.route(LAB, (r) => {
		asked.push(r.request().url());
		return r.abort();
	});
	await silent(app);
	await app.hearTones();
	await app.open({ lang: 'en' });
	await app.choose('settings');
	await app.escape();
	await app.choose('review');
	await app.plus();
	expect(asked).toEqual([]);

	await page.click('[data-ear]');
	await expect(app.tip(), 'the model could not be loaded').toContainText('Listening couldn’t start');
	await expect(page.locator('[data-ear]')).toHaveAttribute('data-ear', '');
	expect(asked.length).toBeGreaterThan(0);
	expect(await app.tones(), 'silent unless asked for').toBe('');
	await app.plus();
	expect(await app.count('.w[data-k="2:59"].hid'), 'the review goes on').toBe(0);
});

test('no microphone: it says so and the review goes on', async ({ app, page }) => {
	await page.route(LAB, (r) => r.abort());
	await page.addInitScript(() => {
		MediaDevices.prototype.getUserMedia = async () => {
			throw new DOMException('no', 'NotAllowedError');
		};
	});
	await app.hearTones();
	await app.open({ cues: 'pings' });
	await app.choose('review');
	await page.click('[data-ear]');
	await expect(app.tip()).toContainText('غير متاح');
	expect(await app.tones(), 'and by sound').toBe('523 349');
	await expect(page.locator('[data-ear]')).toHaveAttribute('data-ear', '');
	await app.plus();
	expect(await app.count('.w[data-k="2:58"].hid')).toBe(0);
});

test('in the Android app: it is told when listening begins and ends', async ({ app, page }) => {
	await page.route(LAB, (r) => r.abort());
	await silent(app);
	await page.addInitScript(() => {
		const told: boolean[] = [];
		Object.assign(window, { told, Shell: { listening: (on: boolean) => told.push(on) > 0 && on } });
	});
	await app.open({ lang: 'en' });
	await app.choose('review');
	await page.click('[data-ear]');
	await expect(app.tip()).toContainText('Listening couldn’t start');
	const told = await page.evaluate(() => (window as unknown as { told: boolean[] }).told);
	expect(told, 'the microphone is not kept for nothing').toContain(true);
	expect(told.at(-1)).toBe(false);
});
