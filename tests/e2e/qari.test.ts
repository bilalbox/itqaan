import { type App, expect, phone, test } from './app.ts';
import { noQaris, qaris, SURAS } from './qaris.ts';

test.use(phone);
/** a word may be lit for less than half a second */
const often = { intervals: [80], timeout: 9000 };
const said = (app: App) =>
	app.page
		.locator('.w.said')
		.evaluateAll((e) => (e as HTMLElement[]).map((x) => `${x.dataset.k}/${x.dataset.w}`));
/** Remembers how often a recording was begun, and the one that was last. */
const watch = (app: App) =>
	app.page.addInitScript(() => {
		const { play } = HTMLMediaElement.prototype;
		Object.assign(window, { begun: 0 });
		HTMLMediaElement.prototype.play = function () {
			if (this.src.startsWith('blob:')) Object.assign(window, { begun: window.begun + 1, player: this });
			return play.call(this);
		};
	});
declare global {
	interface Window {
		begun: number;
		player: HTMLAudioElement;
	}
}
/** With a service worker, on the last page: there the recordings are long enough by the app's own table too. */
async function kept(app: App, prefs: Record<string, unknown> = {}) {
	const asked = await qaris(app, (k) => (k === '1:1' ? 5 : 12));
	await app.open({ lang: 'en', page: 604, ...prefs }, undefined, '112:1');
	await app.page.evaluate(() => navigator.serviceWorker.ready);
	await app.page.reload();
	await app.ready('112:1');
	return asked;
}

test.describe(() => {
	test.use({ serviceWorkers: 'block' }); // or it would fetch the table past the stand-in
	test('plays from an ayah on, points out the word being said, and stops @every', async ({ app, page }) => {
		const asked = await qaris(app);
		await app.open({ lang: 'en' });
		await app.hold('2:59', 3);
		await page.getByRole('button', { name: 'Play from this ayah' }).click();
		await expect(page.locator('#playing')).toHaveText('Ibrahim al-Akhdar');
		await expect.poll(app.top, 'the notes make way').toBeNull();
		await expect.poll(() => said(app), often).toEqual(['2:59/0']);
		await expect.poll(() => said(app), often).toEqual(['2:59/2']);
		expect(asked, 'the sura, and nothing else').toEqual(['akhdar 002']);
		await page.click('#playing');
		await expect(page.locator('#playing')).toHaveCount(0);
		expect(await said(app)).toEqual([]);
	});

	test('from one ayah to the next nothing begins anew, however far into a sura @every', async ({
		app,
		page,
	}) => {
		await watch(app);
		await qaris(app, (k) => (k === '2:285' ? 2 : 15));
		await app.open({ lang: 'en', page: 49 }, undefined, '2:285');
		await app.hold('2:285', 2);
		await page.locator('.play').click();
		await expect.poll(() => said(app), often).toEqual(['2:285/0']);
		await expect.poll(() => said(app), often).toEqual(['2:286/0']);
		expect(await page.evaluate(() => [window.begun, window.player.paused])).toEqual([1, false]);
		const at = await page.evaluate(() => window.player.currentTime);
		expect(at, 'the basmala, 284 ayat, and 2:285').toBeGreaterThan(285 * 15 + 2);
		expect(at).toBeLessThan(285 * 15 + 2 + 4);
		await page.click('#playing');
	});

	test('goes on to the next ayah and page, and from sura to sura to the end', async ({ app, page }) => {
		const asked = await qaris(app, () => 0.4);
		await app.open({ lang: 'en', qari: 'husary' });
		await app.hold('2:61', 2);
		await page.locator('.play').click();
		await expect.poll(app.pageNumber, { timeout: 15_000 }).toBe(10);
		await expect(page.locator('#playing')).toHaveText('Mahmoud Khalil al-Husary');
		await page.click('#playing');

		await page.evaluate(() => {
			localStorage.itqaan = JSON.stringify({ ...JSON.parse(localStorage.itqaan), page: 604 });
		});
		await page.reload();
		await page.waitForSelector('.page[data-p="604"][data-full] .w');
		asked.length = 0;
		await app.hold('113:5', 1);
		await page.locator('.play').click();
		await expect(page.locator('#playing'), 'it ends with the muṣḥaf').toHaveCount(0, { timeout: 20_000 });
		expect(asked).toEqual(['husary 113', 'husary 114']);
	});

	test('the qaris are chosen in the settings, and Saber is heard, whose suras are all there is', async ({
		app,
		page,
	}) => {
		const asked = await qaris(app);
		await app.open({ lang: 'en' });
		await app.choose('settings');
		const row = page.locator('#recited');
		const seg = page.locator('.seg', { has: page.locator('[name=qari]') });
		for (const [name, size] of [
			['al-Husary', '662 MB'],
			['al-Hudhaify', '444 MB'],
			['al-Shuraim', '286 MB'],
			['Saber (qaṣr)', '451 MB'],
		]) {
			await seg.getByText(name).click();
			await expect(row).toContainText(`about ${size}`);
		}
		expect((await app.prefs()).qari).toBe('saber');
		await page.keyboard.press('Escape');
		await app.hold('2:59', 3);
		await page.locator('.play').click();
		await expect(page.locator('#playing')).toHaveText('Saber Abdulhakam (qaṣr al-munfaṣil)');
		await expect.poll(() => said(app), often).toEqual(['2:59/0']);
		expect(asked).toEqual(['saber 002']);
		await page.click('#playing');
	});

	test('in murājaʿah it recites without giving the words away', async ({ app, page }) => {
		await qaris(app);
		await app.open({ lang: 'en' });
		await app.choose('review');
		await app.hold('2:58', 4);
		await page.click('[data-r=play]');
		await expect.poll(() => said(app), often).toEqual(['2:58/0']);
		expect(await app.inked(app.word('2:58', 0))).toBe(false);
		await page.click('#bar [data-s="0"]');
		await expect(page.locator('#playing'), 'leaving stops it').toHaveCount(0);
	});

	test('says so when a recording cannot be fetched, and it is heard once it can', async ({ app, page }) => {
		await noQaris(app);
		await app.open({ lang: 'en' });
		await app.hold('2:58', 4);
		await page.locator('.play').click();
		await expect(app.tip()).toHaveText('The recitation couldn’t play. Check your connection.');
		await expect(page.locator('#playing')).toHaveCount(0);
		await page.context().unrouteAll();
		await qaris(app);
		await page.reload();
		await app.ready();
		await app.hold('2:58', 4);
		await page.locator('.play').click();
		await expect.poll(() => said(app), often).toEqual(['2:58/0']);
		await page.click('#playing');
	});
});

test('the sura after is kept in time, and plays on without a connection', async ({ app, page, context }) => {
	await watch(app);
	const asked = await kept(app);
	await app.hold('113:5', 2);
	await page.locator('.play').click();
	await expect.poll(() => said(app), often).toEqual(['113:5/0']);
	const urls = () =>
		page.evaluate(async () => (await (await caches.open('itqaan-qari-akhdar')).keys()).map((r) => r.url));
	await page.evaluate(() => {
		// the stand-in goes on long after the sura is over
		window.player.currentTime = window.player.duration - 3;
	});
	await expect.poll(async () => (await urls()).some((x) => x.includes('/114-'))).toBe(true);
	expect(asked.length, 'nothing is fetched twice').toBe(new Set(asked).size);
	await context.setOffline(true);
	await context.unroute(SURAS);
	await expect.poll(() => said(app), { intervals: [250], timeout: 25_000 }).toContain('114:1/0');
	await page.click('#playing');
});

test('what was heard plays without a connection, and can be removed', async ({ app, page, context }) => {
	await kept(app);
	await app.hold('112:2', 1);
	await page.locator('.play').click();
	await expect.poll(() => said(app), often).toEqual(['112:2/0']);
	await page.click('#playing');
	await context.setOffline(true);
	await context.unroute(SURAS);
	await page.reload();
	await app.ready('112:1');
	await app.hold('112:2', 1);
	await page.locator('.play').click();
	await expect.poll(() => said(app), often).toEqual(['112:2/0']);
	await page.click('#playing');

	await app.choose('settings');
	const row = page.locator('#recited');
	await expect(row).toContainText('about 494 MB');
	await row.getByRole('button', { name: 'Remove' }).click();
	await row.getByRole('button', { name: 'Tap again to remove' }).click();
	await expect(row.getByRole('button', { name: 'Remove' })).toHaveCount(0);
	expect(await page.evaluate(async () => (await caches.open('itqaan-qari-akhdar')).keys())).toEqual([]);
});
