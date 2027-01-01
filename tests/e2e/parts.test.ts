// Which juzʾ and ḥizb the reader is in, and the ways to another: from the head of the page and from home.
import { type App, desk, expect, phone, test } from './app.ts';

const head = (app: App, p = 9) => app.page.locator(`.page[data-p="${p}"] .where`);
const done = (app: App, p = 9) =>
	head(app, p)
		.locator('b')
		.evaluateAll((e) => (e as HTMLElement[]).map((x) => Number(x.style.getPropertyValue('--done'))));

test.describe('on a phone', () => {
	test.use(phone);

	test('the head says where the top of the page is, and leads on from there @every', async ({
		app,
		page,
	}) => {
		await app.open({ lang: 'en' });
		await expect(head(app)).toHaveText('الجزء الأول · الحزب ١ ½');
		await head(app).click();
		const sheet = page.locator('#parts');
		await expect(sheet).toBeVisible();
		await expect(app.strip(), 'the strip stays away').toHaveCount(0);
		await expect(sheet.locator('h2')).toHaveText('Juzʾ 1 · Ḥizb 1 ½');
		await expect(sheet.locator('[aria-current]')).toContainText('Ḥizb 1');

		// 2:60 is on this very page, 2:75 on the next but one, in the middle of it: each step leads further
		await sheet.locator('[data-step=quarter]').click();
		await expect(sheet.locator('h2')).toHaveText('Juzʾ 1 · Ḥizb 1 ¾');
		expect(await app.pageNumber()).toBe(9);
		await sheet.locator('[data-step=quarter]').click();
		await expect(sheet.locator('h2')).toHaveText('Juzʾ 1 · Ḥizb 2');
		await expect.poll(app.pageNumber).toBe(11);
		await sheet.locator('[data-step=quarter]').click();
		await expect(sheet.locator('h2')).toHaveText('Juzʾ 1 · Ḥizb 2 ¼');
		await sheet.locator('[data-step=juz]').click();
		await expect(sheet.locator('h2')).toHaveText('Juzʾ 2 · Ḥizb 3');
		await expect.poll(app.pageNumber).toBe(22);
		await sheet.locator('[data-step="-hizb"]').click();
		await expect(sheet.locator('h2')).toHaveText('Juzʾ 1 · Ḥizb 2');

		await sheet.getByRole('button', { name: /^Ḥizb 9 / }).click();
		await expect(sheet).toHaveCount(0);
		await expect(page.locator('.page[data-p="82"] .w.found').first()).toHaveAttribute('data-k', '4:24');
	});

	test('it ends at both ends, and a tap outside puts it away @every', async ({ app, page }) => {
		await app.open({ page: 1 }, undefined, '1:1');
		await head(app, 1).click();
		for (const part of ['quarter', 'hizb', 'juz'])
			await expect(page.locator(`#parts [data-step="-${part}"]`)).toBeDisabled();
		await page.mouse.click(195, 150);
		await expect(page.locator('#parts')).toHaveCount(0);
		await expect(app.strip()).toHaveCount(0);
		expect(await app.pageNumber()).toBe(1);
	});

	test('in murājaʿah it goes by what has been revealed', async ({ app }) => {
		await app.open();
		await expect(head(app).locator('.way')).toBeHidden();
		await app.choose('review');
		await expect(head(app).locator('.way')).toBeVisible();
		expect(await done(app)).toEqual([0, 0, 0, 0]);
		await app.plus();
		await app.plus();
		// 2:58 and 2:59, of the 16 ayat from 2:44 on
		expect(await done(app)).toEqual([0, 0, 2 / 16, 0]);
		await expect(head(app)).toHaveText('الجزء الأول · الحزب ١ ½');
		await app.plus();
		await expect(head(app), '2:60 begins a quarter').toHaveText('الجزء الأول · الحزب ١ ¾');
		expect(await done(app)).toEqual([0, 0, 2 / 16, 1 / 15]);
		await app.minus();
		await expect(head(app)).toHaveText('الجزء الأول · الحزب ١ ½');
		await app.plus();
		await app.page.click('#bar [data-s="0"]');
		await expect(head(app), 'over: by the top of the page again').toHaveText('الجزء الأول · الحزب ١ ½');
		await expect(head(app).locator('.way')).toBeHidden();
	});

	test('home lists the sixty aḥzāb under their ajzāʾ', async ({ app, page }) => {
		await app.open({ lang: 'en', page: 82 }, undefined, '4:24');
		await app.choose('find');
		await page.click('#find [data-v=parts]');
		await expect(page.locator('#find .go.part')).toHaveCount(30);
		await expect(page.locator('#find .go.hizb')).toHaveCount(60);
		const here = page.locator('#find .go[aria-current]');
		await expect(here).toBeInViewport();
		await expect(here).toContainText(/Ḥizb 9.*Page 82/s);
		await expect(page.locator('#find .go.hizb').nth(8).locator('.bit')).toHaveText(/^وَٱلۡمُحۡصَنَٰتُ/);
		await expect(
			page.locator('#find .go.hizb').nth(50).locator('.bit'),
			'more than its first ayah',
		).toHaveText(/^حمٓ تَنزِيلُ/);
		await page.fill('#find input', 'hizb 60');
		await expect(page.locator('#find .go')).toHaveCount(1);
		await page.fill('#find input', '');
		await page.locator('#find .go.part', { hasText: 'Juzʾ 30' }).click();
		await expect.poll(app.pageNumber).toBe(582);
	});
});

for (const [width, lang] of [
	[320, 'ar'],
	[360, 'en'],
	[390, 'id'],
] as const)
	test(`the head fits, and so do the steps: ${width}px, ${lang}`, async ({ app, page }) => {
		await page.setViewportSize({ width, height: 780 });
		await app.open({ lang, page: 489 }, undefined, '42:52');
		const wrong = await page.evaluate(() =>
			[...document.querySelectorAll('.page .head')].flatMap((h) => {
				const [sura, where] = [...h.children].map((x) => x.getBoundingClientRect());
				const ok = h.getBoundingClientRect().height < 24 && where.right <= sura.left;
				return ok || !sura.width ? [] : [h.textContent];
			}),
		);
		expect(wrong).toEqual([]);
		await head(app, 489).click();
		for (const b of await page.locator('#parts .steps button').all()) {
			const r = (await b.boundingBox())!;
			expect(r.width).toBeGreaterThanOrEqual(40);
			expect(r.x + r.width).toBeLessThanOrEqual(width);
		}
	});

test.describe('by keyboard', () => {
	test.use(desk);
	test('the head of an open page can be reached, and has the focus again', async ({ app, page }) => {
		await app.open({ lang: 'en' });
		await page.keyboard.press('Tab');
		await expect(page.locator('.page[data-p="9"] .suras')).toBeFocused();
		await page.keyboard.press('Tab');
		await expect(head(app)).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(page.locator('#parts')).toBeVisible();
		await page.keyboard.press('ArrowLeft');
		await app.escape();
		await expect(page.locator('#parts')).toHaveCount(0);
		await expect(head(app)).toBeFocused();
		expect(await app.pageNumber(), 'the arrow was not for the page').toBe(9);
	});
});
