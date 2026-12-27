import { type App, expect, phone, test } from './app.ts';

test.use(phone);
const EVERY = /^https:\/\/(www\.)?everyayah\.com\//;
/** Stands in for EveryAyah: recordings of silence, as long as asked. Returns what was fetched. */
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
/** a word may be lit for less than half a second */
const often = { intervals: [80], timeout: 9000 };
const said = (app: App) =>
	app.page
		.locator('.w.said')
		.evaluateAll((e) => (e as HTMLElement[]).map((x) => `${x.dataset.k}/${x.dataset.w}`));

test.describe(() => {
	test.use({ serviceWorkers: 'block' }); // WebKit lets it past the stand-in
	test('plays from an ayah on, points out the word being said, and stops @every', async ({ app, page }) => {
		const asked = await everyAyah(app, () => 20);
		await app.open({ lang: 'en' });
		await app.hold('2:59', 3);
		await page.getByRole('button', { name: 'Play from this ayah' }).click();
		await expect(page.locator('#playing')).toHaveText('Ibrahim al-Akhdar');
		await expect.poll(app.top, 'the notes make way').toBeNull();
		await expect.poll(() => said(app), often).toEqual(['2:59/0']);
		await expect.poll(() => said(app), often).toEqual(['2:59/2']);
		await expect
			.poll(() => asked.filter((x) => /002(059|06\d)/.test(x)).length, 'the page and the next are kept')
			.toBe(3 + 8);
		expect(new Set(asked).size, 'nothing is fetched twice').toBe(asked.length);
		await page.click('#playing');
		await expect(page.locator('#playing')).toHaveCount(0);
		expect(await said(app)).toEqual([]);
	});
});

test('goes on to the next ayah and page, with the basmala before a sura', async ({ app, page }) => {
	const asked = await everyAyah(app, () => 0.4);
	await app.open({ lang: 'en', qari: 'husary' });
	await app.hold('2:61', 2);
	await page.locator('.play').click();
	await expect.poll(app.pageNumber, { timeout: 15_000 }).toBe(10);
	await expect(page.locator('#playing')).toHaveText('Mahmoud Khalil al-Husary');
	await page.click('#playing');
	expect(asked.every((x) => x.startsWith('Husary_64kbps/'))).toBe(true);

	await page.evaluate(() => {
		localStorage.itqaan = JSON.stringify({ ...JSON.parse(localStorage.itqaan), page: 604 });
	});
	await page.reload();
	await page.waitForSelector('.page[data-p="604"][data-full] .w');
	asked.length = 0;
	await app.hold('113:5', 1);
	await page.locator('.play').click();
	await expect(page.locator('#playing'), 'it ends with the muṣḥaf').toHaveCount(0, { timeout: 20_000 });
	expect(asked).toContain('Husary_64kbps/001001.mp3');
	expect(asked).toContain('Husary_64kbps/114006.mp3');
});

test('the qaris added later are chosen in the settings, and play from their own recordings', async ({
	app,
	page,
}) => {
	const hosts: string[] = [];
	page.on('request', (r) => {
		if (EVERY.test(r.url())) hosts.push(r.url());
	});
	await everyAyah(app, () => 20);
	await app.open({ lang: 'en', page: 83 }, undefined, '4:31');
	await app.choose('settings');
	const row = page.locator('#recited');
	const seg = page.locator('.seg', { has: page.locator('[name=qari]') });
	await seg.getByText('al-Hudhaify').click();
	await expect(row).toContainText('about 855 MB');
	await seg.getByText('al-Shuraim').click();
	await expect(row).toContainText('about 530 MB');
	expect((await app.prefs()).qari).toBe('shuraim');
	await page.keyboard.press('Escape');
	await app.hold('4:31', 3);
	await page.locator('.play').click();
	await expect(page.locator('#playing')).toHaveText('Saud al-Shuraim');
	await expect.poll(() => said(app), often).toEqual(['4:31/0']);
	expect(hosts[0]).toBe('https://www.everyayah.com/data/Saood_ash-Shuraym_64kbps/004031.mp3');
	await expect.poll(() => hosts).toContain('https://everyayah.com/data/Saood_ash-Shuraym_64kbps/004032.mp3');
	await page.click('#playing');
});

test('in murājaʿah it recites without giving the words away', async ({ app, page }) => {
	await everyAyah(app, () => 20);
	await app.open({ lang: 'en' });
	await app.choose('review');
	await app.hold('2:58', 4);
	await page.click('[data-r=play]');
	await expect.poll(() => said(app), often).toEqual(['2:58/0']);
	expect(await app.inked(app.word('2:58', 0))).toBe(false);
	await page.click('#bar [data-s="0"]');
	await expect(page.locator('#playing'), 'leaving stops it').toHaveCount(0);
});

test('says so when a recording cannot be fetched', async ({ app, page }) => {
	await page.context().route('https://everyayah.com/**', (r) => r.abort());
	await app.open({ lang: 'en' });
	await app.hold('2:58', 4);
	await page.locator('.play').click();
	await expect(app.tip()).toHaveText('The recitation couldn’t play. Check your connection.');
	await expect(page.locator('#playing')).toHaveCount(0);
});

test('a sura that begins on the next page plays on without a connection, basmala and all', async ({
	app,
	page,
	context,
}) => {
	let asked = await everyAyah(app, () => 0.4);
	await app.open({ lang: 'en', page: 49 }, undefined, '2:283');
	await page.evaluate(() => navigator.serviceWorker.ready);
	await page.reload();
	await app.ready('2:283');
	await context.unroute(EVERY);
	asked = await everyAyah(app, (file) => (/002286|003001/.test(file) ? 4 : 0.4));
	await app.hold('2:286', 3);
	await page.locator('.play').click();
	const kept = () =>
		page.evaluate(async () => {
			const urls = async (name: string) => (await (await caches.open(name)).keys()).map((r) => r.url);
			return [...(await urls('itqaan-qari-akhdar')), ...(await urls('itqaan-data'))];
		});
	await expect
		.poll(async () => (await kept()).some((x) => x.endsWith('/003009.mp3')), { timeout: 5000 })
		.toBe(true);
	expect((await kept()).filter((x) => /001001\.mp3$|akhdar\/p50\.json$/.test(x))).toHaveLength(2);
	expect(asked.length, 'nothing is fetched twice').toBe(new Set(asked).size);
	await context.setOffline(true);
	await context.unroute(EVERY);
	await expect.poll(() => said(app), { intervals: [250], timeout: 15_000 }).toContain('3:1/0');
	await page.click('#playing');
});

test('what was heard plays without a connection, and can be removed', async ({ app, page, context }) => {
	const asked = await everyAyah(app, () => 20);
	await app.open({ lang: 'en' });
	await page.evaluate(() => navigator.serviceWorker.ready);
	await page.reload();
	await app.ready();
	await app.hold('2:60', 8);
	await page.locator('.play').click();
	await expect.poll(() => new Set(asked).size).toBeGreaterThan(8);
	await app.wait(400);
	await page.click('#playing');
	await context.setOffline(true);
	await context.unroute(EVERY);
	await page.reload();
	await app.ready();
	await app.hold('2:60', 8);
	await page.locator('.play').click();
	await expect.poll(() => said(app), often).toEqual(['2:60/0']);
	await page.click('#playing');

	await app.choose('settings');
	const row = page.locator('#recited');
	await expect(row).toContainText('about 460 MB');
	await row.getByRole('button', { name: 'Remove' }).click();
	await row.getByRole('button', { name: 'Tap again to remove' }).click();
	await expect(row.getByRole('button', { name: 'Remove' })).toHaveCount(0);
	expect(await page.evaluate(async () => (await caches.open('itqaan-qari-akhdar')).keys())).toEqual([]);
	await page
		.locator('.seg', { has: page.locator('[name=qari]') })
		.getByText('al-Husary')
		.click();
	await expect(row).toContainText('about 1.2 GB');
	expect((await app.prefs()).qari).toBe('husary');
});
