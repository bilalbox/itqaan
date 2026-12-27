// A new version in the browser: the built app behind a server that can say its service worker has changed.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { App, expect, phone, test } from './app.ts';

let server: Server;
let site: string;
let version = 1;
test.beforeAll(async ({ baseURL }) => {
	server = createServer(async (q, r) => {
		const from = await fetch(new URL(q.url!, baseURL));
		const body = Buffer.from(await from.arrayBuffer());
		r.writeHead(from.status, {
			'content-type': from.headers.get('content-type') ?? '',
			'cache-control': 'no-cache',
		});
		r.end(q.url === '/sw.js' ? `${body}\n// ${version}` : body);
	});
	await new Promise<void>((done) => server.listen(0, 'localhost', done));
	site = `http://localhost:${(server.address() as AddressInfo).port}`;
});
test.afterAll(() => server.close());

for (const [lang, says, cta] of [
	['ar', 'توجد نسخة جديدة', 'حدّث الآن'],
	['en', 'An update is available', 'Update now'],
	['id', 'Pembaruan tersedia', 'Perbarui'],
])
	test(`a new version is told of on the way to the settings and in them, and waits to be asked for: ${lang}`, async ({
		browser,
	}) => {
		const context = await browser.newContext({ ...phone, baseURL: site });
		const page = await context.newPage();
		const app = new App(page);
		await app.open({ lang });
		await page.evaluate(() => navigator.serviceWorker.ready);
		await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
		await app.choose('settings');
		await expect(page.locator('#update'), 'the first visit is no update').toHaveCount(0);
		await app.escape();

		version++;
		await page.reload();
		await app.ready();
		await page.evaluate(() => Object.assign(window, { same: true }));
		await app.choose('settings');
		const banner = page.locator('#update');
		await expect(banner).toContainText(says, { timeout: 20_000 });
		await app.escape();
		await page.mouse.click(195, 822);
		const gear = page.locator('#strip .glows');
		await expect(gear).toHaveAttribute('aria-label', new RegExp(says));
		const { x, width } = (await gear.boundingBox())!;
		expect(x >= 0 && x + width <= 390, 'all of it is on the screen').toBe(true);
		if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/glow-${lang}.png` });
		await gear.click();
		await app.wait(450);
		if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/up-${lang}.png` });
		expect(await page.evaluate(() => 'same' in window), 'nothing is loaded again unasked').toBe(true);
		await banner.getByRole('button', { name: cta }).click();
		await expect.poll(() => page.evaluate(() => 'same' in window).catch(() => true)).toBe(false);
		await app.ready();
		expect(await app.prefs()).toMatchObject({ lang });
		await app.choose('settings');
		await expect(banner, 'it is the new version now').toHaveCount(0);
		await context.close();
	});
