import { type App, desk, expect, phone, test } from './app.ts';

const found = (app: App) =>
	app.page
		.locator('.w.found')
		.evaluateAll((e) => (e as HTMLElement[]).map((x) => `${x.dataset.k}/${x.dataset.w}`));

test.describe('on a phone', () => {
	test.use(phone);

	test('the sura in the head leads to the list, which opens at it, and on to another @every', async ({
		app,
		page,
	}) => {
		await app.open({ lang: 'en' });
		await app.choose('find');
		await page.click('#find [data-v=parts]');
		await page.click('#find .resume');
		await page.locator('.page[data-p="9"] .suras').click();
		await expect(page.locator('#find [data-v=suras]')).toHaveAttribute('aria-pressed', 'true');
		const here = page.locator('#find .go[aria-current]');
		await expect(here).toContainText('Al-Baqarah');
		await expect(here).toBeInViewport();
		await expect(page.locator('#find input'), 'no keyboard until it is asked for').not.toBeFocused();
		await expect(page.locator('#find .go')).toHaveCount(144);
		await page.locator('#find .go', { hasText: 'Al-Kahf' }).click();
		await expect(page.locator('#find')).toBeHidden();
		await page.waitForSelector('.page[data-p="293"][data-full] .w');
		await app.wait(300);
		expect(await app.pageNumber()).toBe(293);
		expect((await app.prefs()).page).toBe(293);
	});

	test('the search button is ready to be typed in, and back still leads to the page @every', async ({
		app,
		page,
	}) => {
		await app.open();
		await page.mouse.click(195, 822);
		// within the tap itself: later is too late for the keyboard of an iPhone
		const at = await page.locator('#strip [data-a=find]').evaluate((e: HTMLElement) => {
			e.click();
			return document.activeElement?.tagName;
		});
		expect(at).toBe('INPUT');
		await app.wait(450);
		await expect(page.locator('#find input')).toBeFocused();
		await page.keyboard.type('100');
		await page.keyboard.press('Enter');
		await expect.poll(app.pageNumber).toBe(100);
		await page.goBack();
		await expect(page.locator('#find')).toBeVisible();
		await expect(page.locator('#find input'), 'not asked for this time').not.toBeFocused();
	});

	test('words of an ayah lead to it, and a tap clears the mark', async ({ app, page }) => {
		await app.open({ tajwid: true });
		await app.choose('find');
		await page.fill('#find input', 'سيقول السفهاء من الناس');
		await expect(page.locator('#find .go')).toHaveCount(1);
		await expect(page.locator('#find .bit b')).toHaveText(/سَيَقُولُ .+ مِنَ .+اسِ$/);
		await page.keyboard.press('Enter');
		await page.waitForSelector('.w.found');
		expect(await app.pageNumber()).toBe(22);
		expect(await found(app)).toEqual(['2:142/0', '2:142/1', '2:142/2', '2:142/3']);
		// at night the colours need another font: the page is drawn again, and the words are still pointed out
		const ink = () => page.locator('.page[data-p="22"] .l').first().getAttribute('style');
		const before = await ink();
		await page.emulateMedia({ colorScheme: 'dark' });
		await expect.poll(ink).not.toBe(before);
		await expect.poll(() => found(app)).toHaveLength(4);
		await page.mouse.click(195, 822);
		await expect(page.locator('.w.arrive')).toHaveCount(0);
	});

	test('nothing found, and back to the page being read', async ({ app, page }) => {
		await app.open();
		await app.choose('find');
		await page.fill('#find input', 'كلام ليس فيه');
		await expect(page.locator('#find [role=status]')).toHaveText('لم أجد شيئًا');
		await page.keyboard.press('Enter');
		await expect(page.locator('#find')).toBeVisible();
		await page.click('#find .resume');
		await expect(page.locator('#find')).toBeHidden();
		expect(await app.pageNumber()).toBe(9);
		await app.choose('find');
		await expect(page.locator('#find input'), 'it starts afresh').toHaveValue('');
	});

	test('home comes first, and back leads to it @every', async ({ page }) => {
		const home = page.locator('#find');
		await page.goto('/');
		await expect(home, 'the first visit').toBeVisible();
		await page.locator('#find .go', { hasText: 'الكهف' }).click();
		await expect(home).toBeHidden();
		await page.waitForSelector('.page[data-p="293"][data-full] .w');
		await page.goBack();
		await expect(home).toBeVisible();
		await expect(page.locator('#find .resume')).toContainText('٢٩٣');
		await page.reload();
		await expect(home, 'left at home').toBeVisible();
		await page.goForward();
		await expect(home).toBeHidden();
		// a visit of its own, as when the app is opened again
		const again = await page.context().newPage();
		await again.goto('/');
		await again.waitForSelector('.page[data-p="293"][data-full] .w');
		await expect(again.locator('#find'), 'left in the mushaf').toBeHidden();
		await again.mouse.click(195, 822); // browsers pass over what was never touched
		await again.goBack();
		await expect(again.locator('#find')).toBeVisible();
		await again.locator('#find form button').click();
		await expect(again.locator('#settings')).toBeVisible();
		await again.keyboard.press('Escape');
		await expect(again.locator('#settings')).toBeHidden();
		await expect(again.locator('#find')).toBeVisible();
	});

	test('in murajaʿah the ayah found stays hidden', async ({ app, page }) => {
		await app.open();
		await app.choose('review');
		await app.choose('find');
		await page.fill('#find input', '2:142');
		await page.keyboard.press('Enter');
		await page.waitForSelector('.w.found');
		await app.wait(300);
		await expect(page.locator('.w.found:not(.end):not(.hid)')).toHaveCount(0);
	});
});

test.describe('at the foot of the page', () => {
	test.use({ ...phone, viewport: { width: 360, height: 780 } });
	for (const lang of ['ar', 'en', 'id'])
		test(`nothing stands on anything else (${lang})`, async ({ app, page }) => {
			await app.open({ lang, held: false });
			await page.mouse.click(180, 758);
			const strip = (await app.strip().boundingBox())!;
			expect(strip.x).toBeGreaterThanOrEqual(0);
			expect(strip.x + strip.width).toBeLessThanOrEqual(360);
			await page.click('#strip [data-a=review]');
			await app.wait(450);
			await expect(page.locator('#hint')).toBeHidden();
			const boxes = await page
				.locator('#bar button, .page[data-p="9"] .foot > span:not(#hint)')
				.evaluateAll((e) => e.map((x) => x.getBoundingClientRect()).map((r) => [r.left, r.right]));
			expect(boxes).toHaveLength(5);
			boxes.sort((a, b) => a[0] - b[0]);
			for (let i = 1; i < boxes.length; i++) expect(boxes[i][0]).toBeGreaterThanOrEqual(boxes[i - 1][1]);
		});
});

test.describe('on a computer', () => {
	test.use(desk);
	test('the sura in the head leads to the list, and not to typing', async ({ app, page }) => {
		await app.open();
		await page.locator('.page[data-p="9"] .suras').click();
		await expect(page.locator('#find .go[aria-current]')).toBeInViewport();
		await app.wait(300);
		await expect(page.locator('#find input')).not.toBeFocused();
	});
	test('typing starts at once', async ({ app, page }) => {
		await app.open();
		await app.choose('find');
		await expect(page.locator('#find input')).toBeFocused();
		await page.keyboard.type('page 100');
		await page.keyboard.press('Enter');
		await page.waitForSelector('.page[data-p="100"][data-full] .w');
		expect((await app.prefs()).page).toBe(100);
	});
});
