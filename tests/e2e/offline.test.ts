import { type App, expect, phone, test } from './app.ts';

test.use(phone);
/** the first visit, up to when its pages are kept */
async function visited(app: App) {
	await app.open({ lang: 'en' });
	await app.page.evaluate(() => navigator.serviceWorker.ready);
	await expect
		.poll(() => app.page.evaluate(async () => (await (await caches.open('itqaan-fonts')).keys()).length))
		.toBeGreaterThan(5);
}

test('a page opened once opens again without a connection', async ({ app, page, context }) => {
	await visited(app);
	await context.setOffline(true);
	await page.reload();
	await app.ready();
	await app.hold('2:60', 8);
	await expect(page.locator('.pane[data-f=word] .word')).toBeVisible();
	await app.escape();

	for (let i = 0; i < 6; i++) {
		await page.keyboard.press('ArrowLeft');
		await app.wait(700);
	}
	expect(await app.pageNumber()).toBe(15);
	await expect(page.locator('.page[data-p="15"] .none'), 'a new page says why it is empty').toHaveText(
		'This page isn’t saved for reading offline',
	);
	await context.setOffline(false);
	await page.keyboard.press('ArrowRight');
	await app.wait(700);
	await page.keyboard.press('ArrowLeft');
	await page.waitForSelector('.page[data-p="15"][data-full] .w');

	await context.setOffline(true);
	await page.goto('/');
	await page.waitForSelector('.page[data-p="15"][data-full] .w');
	await app.choose('find');
	await page.fill('#find input', 'وإذ قلنا ادخلوا');
	await expect(page.locator('#find .go'), 'the search works too').toContainText(['Al-Baqarah 58']);
	await page.goto('/privacy/');
	await expect(page.locator('h1:visible')).toHaveText('Privacy');
});

test('the whole muṣḥaf can be downloaded', async ({ app, page, context }) => {
	await visited(app);
	await app.choose('settings');
	const row = page.locator('#away');
	await expect(row).toContainText('125 MB');
	await row.getByRole('button', { name: 'Download' }).click();
	await expect(row).toContainText('of 604 pages saved');
	await row.getByRole('button', { name: 'Stop' }).click();
	await row.getByRole('button', { name: 'Download' }).click();
	await expect(row).toContainText('The whole muṣḥaf is saved', { timeout: 45_000 });
	await expect(row.getByRole('button')).toHaveCount(0);
	await page.keyboard.press('Escape');
	await context.setOffline(true);
	await page.evaluate(() => {
		localStorage.itqaan = JSON.stringify({ ...JSON.parse(localStorage.itqaan), page: 604 });
	});
	await page.reload();
	await page.waitForSelector('.page[data-p="604"][data-full] .w');
});
