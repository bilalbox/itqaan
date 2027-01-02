import { desk, expect, phone, test } from './app.ts';

test.describe('murājaʿah on a phone', () => {
	test.use(phone);

	test('hide, peek, reveal and hide again @every', async ({ app }) => {
		await app.open();
		await app.choose('review');
		expect(await app.count('.w.hid'), 'every word is hidden').toBe(await app.count('.w:not(.end)'));
		expect(await app.count('.w.end.hid'), 'ayah numbers stay').toBe(0);

		await app.word('2:58', 5).click();
		await app.wait(400);
		expect(await app.inked(app.word('2:58', 5)), 'a tap shows the word').toBe(true);
		expect(await app.inked(app.word('2:58', 6)), 'and no other').toBe(false);
		await app.wait(2100);
		expect(await app.inked(app.word('2:58', 5)), 'it hides again after two seconds').toBe(false);

		await app.word('2:60', -1).click();
		await app.wait(300);
		expect(await app.count('.w.hid[data-k="2:60"]'), 'a number shows its ayah').toBe(0);
		expect(await app.count('.w.hid[data-k="2:59"]')).toBeGreaterThan(0);
		await app.word('2:60', -1).click();
		await app.wait(300);
		expect(await app.count('.w.hid[data-k="2:60"]'), 'and hides it').toBeGreaterThan(0);

		await app.plus();
		await app.plus();
		expect(await app.count('.w.hid[data-k="2:58"], .w.hid[data-k="2:59"]')).toBe(0);
		expect(await app.count('.w.hid[data-k="2:60"]')).toBeGreaterThan(0);
		await app.minus();
		expect(await app.count('.w.hid[data-k="2:59"]'), '− hides the last one').toBeGreaterThan(0);
		expect(await app.count('.w.hid[data-k="2:58"]')).toBe(0);
	});

	test('− held hides the whole page again, and marks stay @every', async ({ app, page }) => {
		await app.open({ lang: 'en' });
		await app.choose('review');
		const all = await app.count('.w.hid');
		await app.word('2:58', 5).click(); // a miss
		const marks = await app.marks();
		for (let i = 0; i < 3; i++) await app.plus();
		await app.minus();
		expect(await app.count('.w.hid[data-k="2:59"]'), 'a tap hides one').toBe(0);
		await expect(app.tip()).toHaveText('Hold − to hide the whole page, or + to reveal it');

		const minus = page.locator('#bar [data-s="-1"]');
		await minus.hover();
		await page.mouse.down();
		await expect(minus).toBeDisabled();
		await page.mouse.up();
		expect(await app.count('.w.hid')).toBe(all);
		expect(await app.marks()).toEqual(marks);
		expect(await app.pageNumber()).toBe(9);

		await app.plus();
		await app.plus();
		await app.minus();
		expect(await app.count('.w.hid[data-k="2:58"]'), 'a tap after it hides one again').toBe(0);
		await page.evaluate(() => (document.activeElement as HTMLElement).blur());
		await page.keyboard.press('_');
		await app.wait(300);
		expect(await app.count('.w.hid'), 'and by keyboard').toBe(all);
	});

	test('+ held reveals the whole page, stays on it, and counts nothing as known @every', async ({
		app,
		page,
	}) => {
		await app.open({ lang: 'en' });
		await app.choose('review');
		const all = await app.count('.w.hid');
		await app.word('2:58', 5).click(); // a miss, that reciting the ayah would ease
		const marks = await app.marks();
		await app.wait(2600); // time enough to have said something
		await page.locator('#bar [data-s="1"]').hover();
		await page.mouse.down();
		await expect.poll(() => app.count('.w.hid')).toBe(0);
		await page.mouse.up();
		await app.wait(900);
		expect(await app.pageNumber(), 'letting go does not turn the page').toBe(9);
		expect(await app.marks()).toEqual(marks);
		await page.evaluate(() => (document.activeElement as HTMLElement).blur()); // keys on a button are the button's
		await page.keyboard.press('_');
		await app.wait(300);
		expect(await app.count('.w.hid')).toBe(all);
		await page.keyboard.press('Shift+Space');
		await app.wait(300);
		expect(await app.count('.w.hid'), 'and by keyboard').toBe(0);
	});

	test('long presses, and on to the next page', async ({ app, page }) => {
		await app.open();
		await app.choose('review');
		await app.plus();
		await app.hold('2:60', 4);
		await expect(app.chooser().locator('.opt.do')).toHaveCount(3);
		await expect(app.surface(), 'a hidden word raises no notes').toBeHidden();
		await page.click('[data-r=upTo]');
		await app.wait(300);
		expect(await app.count('.w.hid')).toBe(await app.count('.w[data-k="2:61"]:not(.end)'));
		await app.hold('2:59', -1);
		await page.click('[data-r=from]');
		await app.wait(300);
		expect(await app.count('.w.hid[data-k="2:59"]')).toBeGreaterThan(0);
		expect(await app.count('.w.hid[data-k="2:58"]')).toBe(0);
		await app.hold('2:58', 5);
		await expect(app.surface(), 'a revealed word raises its notes').toBeVisible();
		await app.escape();

		for (let i = 0; i < 3; i++) await app.plus();
		expect(await app.count('.w.hid'), 'the page is complete').toBe(0);
		await app.plus();
		await app.wait(900);
		expect(await app.pageNumber()).toBe(10);
		expect(await app.count('.w.hid', 10), 'the next page starts hidden').toBeGreaterThan(50);
		await expect(page.locator('#bar [data-s="-1"]')).toBeDisabled();
		await page.keyboard.press('ArrowRight');
		await app.wait(900);
		await page.click('#bar [data-s="0"]');
		await app.wait(400);
		expect(await app.count('.w.hid'), 'done gives the page back').toBe(0);
		await expect(app.bar()).toBeHidden();
	});

	test('a second word held takes the menu, and the light, from the first', async ({ app, page }) => {
		await app.open();
		await app.choose('review');
		await app.hold('2:58', 3);
		await app.hold('2:61', 9);
		await expect(app.chooser()).toHaveCount(1);
		expect(
			await page
				.locator('.w.on')
				.evaluateAll((e) => (e as HTMLElement[]).map((x) => `${x.dataset.k}/${x.dataset.w}`)),
		).toEqual(['2:61/9']);
	});

	test('the test and murājaʿah replace each other', async ({ app, page }) => {
		await app.open({ tajwid: true, theme: 'dark', lang: 'en' });
		await app.choose('review');
		await page.mouse.click(195, 822);
		await expect(app.strip()).toBeVisible();
		await expect(app.bar()).toBeHidden();
		await page.click('[data-a=test]');
		await app.wait(500);
		expect(await app.count('.w.hid')).toBe(0);
		expect(await app.count('.w.mask')).toBeGreaterThan(0);
		await expect(app.bar()).toBeHidden();
		await app.choose('review');
		expect(await app.count('.w.mask')).toBe(0);
		expect(await app.count('.w.hid')).toBeGreaterThan(0);
	});
});

test.describe('murājaʿah on a wide screen', () => {
	test.use(desk);
	test('+ goes on from the right page to the left one', async ({ app, page }) => {
		await app.open();
		await app.choose('review');
		for (let i = 0; i < 5; i++) {
			await page.keyboard.press(' ');
			await app.wait(200);
		}
		expect(await app.count('.w.hid')).toBe(0);
		expect(await app.count('.w[data-k="2:62"].hid', 10)).toBe(0);
		expect(await app.count('.hid', 10)).toBeGreaterThan(0);
	});
});

test.describe('a page that has not been drawn', () => {
	test.use({ serviceWorkers: 'block' });
	const PAGE = (p: number) => `**/data/p${p}.json`;

	test.describe('alone', () => {
		test.use(phone);
		test('+ and − wait for it, and the arrows still turn', async ({ app, page }) => {
			await page.route(PAGE(10), (r) => r.abort());
			await app.open();
			await app.choose('review');
			await page.keyboard.press('ArrowLeft');
			await app.wait(900);
			expect(await app.pageNumber()).toBe(10);
			expect(await app.count('.w', 10)).toBe(0);
			await app.plus();
			await app.wait(900);
			expect(await app.pageNumber(), 'it is not passed over').toBe(10);
			await page.keyboard.press('ArrowRight');
			await app.wait(900);
			expect(await app.pageNumber()).toBe(9);
			await page.unroute(PAGE(10));
			await page.keyboard.press('ArrowLeft');
			await page.waitForSelector('.page[data-p="10"][data-full]');
			await app.wait(900);
			expect(await app.count('.w:not(.hid):not(.end)', 10), 'nothing was given away').toBe(0);
			await app.plus();
			expect(await app.count('.w.hid[data-k="2:62"]', 10)).toBe(0);
		});
	});
	test.describe('beside one that has', () => {
		test.use(desk);
		test('+ gives back what can be seen, then waits', async ({ app, page }) => {
			await page.route(PAGE(9), (r) => r.abort());
			await app.open({}, undefined, '2:62');
			await app.choose('review');
			await app.plus();
			expect(await app.count('.w.hid[data-k="2:62"]', 10)).toBe(0);
			for (let i = 0; i < 9; i++) await app.plus();
			expect(await app.count('.w.hid', 10)).toBe(0);
			await app.wait(600);
			expect(await app.pageNumber()).toBe(9);
			for (let i = 0; i < 8; i++) await app.minus();
			await expect(page.locator('#bar [data-s="-1"]'), 'nothing left to hide').toBeDisabled();
		});
	});
});

test('space unfolds what has the focus in the notes, and reveals nothing', async ({ app, page }) => {
	await app.open({ facet: 'ayah' });
	await app.choose('review');
	await app.plus();
	const hidden = await app.count('.hid');
	await app.hold('2:58', 2);
	const fold = page.locator('#surface .pane[data-f=ayah] details').first();
	await fold.locator('summary').focus();
	await page.keyboard.press('Space');
	await expect(fold).toHaveAttribute('open', '');
	expect(await app.count('.hid')).toBe(hidden);
});

test.describe('with what was heard stood in for', () => {
	test.use({ ...phone, baseURL: 'http://localhost:4180/' }); // where the modules can be reached

	test('Done lists what there is to look at, leads to it and back, and a second Done to the mushaf', async ({
		app,
		page,
	}) => {
		await app.open({ lang: 'en' });
		await app.choose('review');
		await app.plus();
		await app.plus();
		await page.evaluate(async () => {
			const at = '/src/lib/reciting.ts';
			const { reciting } = await import(/* @vite-ignore */ at);
			reciting.now.doubted('2:58', [
				{ word: 3, heard: ['', 'a', ''], was: ['', 'i', ''] },
				{ word: 5, heard: null, was: ['', 'b', ''] },
			]);
			reciting.now.heard([{ type: 'slip', about: 'other', words: [{ k: '2:59', w: 2 }] }]);
		});
		await page.click('#bar [data-s="0"]');
		const list = page.locator('#voice');
		await expect(list.locator('.big')).toHaveText('3');
		await expect(list.locator('.slips')).toHaveCount(2);
		await expect(list.locator('.apart')).toHaveText('2 letters or vowels to look at');
		await expect(list.locator('.row2 button')).toHaveText(['Done']);
		await app.wait(400);
		await page.screenshot({ path: 'test-results/end-list.png' });
		await list.locator('.slips .sound, .slips li.sound').first().locator('button').click();
		await expect(list).toHaveCount(0);
		await expect(app.word('2:58', 3)).toHaveClass(/sound/);
		await app.word('2:58', 3).click();
		await expect(app.chooser()).toContainText('Vowel');
		await page.click('[data-r=fine]');
		await page.goBack();
		await expect(list.locator('.big'), 'taken back').toHaveText('2');
		await list.locator('.row2 button').click();
		await expect(list).toHaveCount(0);
		await app.wait(400);
		expect(await app.pageNumber()).toBe(9);
		await expect(app.bar()).toBeHidden();
		await expect(page.locator('.w.slip'), 'the recitation is over').toHaveCount(0);
		expect(Object.keys(await app.marks()), 'only the word that was another').toEqual(['2:59/2']);
	});
});
