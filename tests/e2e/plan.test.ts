// The review plan in the browser: setting it up, the line on home, reciting what is due from page to page, how it went, the map, and
// what is kept.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { type App, desk, expect, phone, test } from './app.ts';

const DAY = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60_000) / 864e5);
/** a plan of these pages, all in the portion of today, and weak ones that return today */
const planOf = (portion: number[], weak: number[] = [], pace = 1) => ({
	v: 1,
	pace,
	at: portion[0] ?? 1,
	since: DAY,
	returned: [DAY - 1, 0],
	pages: Object.fromEntries([
		...portion.map((p) => [p, [0, 0, [[DAY - 30, 0, 0]]]]),
		...weak.map((p) => [p, [2, [0, DAY], [[DAY - 1, 0, 2]]]]),
	]),
});
async function begin(app: App, plan?: object, prefs = {}, extra: Record<string, unknown> = {}) {
	await app.page.addInitScript(
		([x, more]) => {
			if (x) localStorage['itqaan-plan'] ??= JSON.stringify(x);
			for (const [k, v] of Object.entries(more)) localStorage[k] ??= JSON.stringify(v);
		},
		[plan, extra] as const,
	);
	await app.open({ lang: 'en', home: true, ...prefs });
}
const kept = (page: Page) => page.evaluate(() => JSON.parse(localStorage['itqaan-plan'] ?? 'null'));
const line = (page: Page) => page.locator('#find .today');
const shot = async (page: Page, name: string) => {
	if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${name}.png` });
};
/** Recites a page by hand: slowly enough to have said it. */
async function byHand(app: App, page: Page, p: number) {
	await page.waitForSelector(`.page[data-p="${p}"][data-full] .w.hid`);
	const ayat = await page.locator(`.page[data-p="${p}"] .w.end`).count();
	for (let i = 0; i < ayat; i++) {
		await page.evaluate(() => {
			const w = window as unknown as { ahead: number };
			w.ahead = (w.ahead ?? 0) + 120_000;
		});
		await app.plus();
	}
}
/** The clock that times an ayah can be put forward. */
const clock = (page: Page) =>
	page.addInitScript(() => {
		const now = performance.now.bind(performance);
		performance.now = () => now() + ((window as unknown as { ahead?: number }).ahead ?? 0);
	});

test.describe('on a phone', () => {
	test.use(phone);

	test('it is set up from home, and changed @every', async ({ app, page }) => {
		await begin(app);
		await expect(line(page)).toHaveText('Plan your review');
		await line(page).click();
		await expect(page.locator('#plan h1')).toHaveText('What have you memorised?');
		const start = page.locator('#plan .main');
		await expect(start).toBeDisabled();
		await page.click('#plan .tiles [data-n="30"]');
		await expect(page.locator('#plan [role=status]')).toHaveText('About 1 page a day');
		await page.click('#plan .tiles [data-n="29"]');
		await page.click('#plan .tiles [data-n="29"]');
		await expect(page.locator('#plan .tiles [data-n="29"]')).toHaveAccessibleName('Juzʾ 29: shaky');
		await shot(page, 'setup');
		await page.getByText('By surah').click();
		await page.click('#plan .tiles [data-n="36"]');
		await shot(page, 'setup-sura');
		await page.getByText('7 days').click();
		await start.click();
		await expect(page.locator('#plan')).toHaveCount(0);
		await expect(line(page)).toHaveText('Today: 6 pages');
		const x = await kept(page);
		expect(x.pace).toBe(7);
		expect(Object.keys(x.pages)).toHaveLength(43 + 5);
		expect(x.pages['562'][0], 'shaky').toBe(1);

		await line(page).click();
		await page.getByRole('button', { name: 'Change plan' }).click();
		await expect(page.locator('#plan .tiles [data-n="29"]')).toHaveAccessibleName('Juzʾ 29: shaky');
		await page.getByText('Other', { exact: true }).click();
		await page.fill('#plan .own input', '0');
		await expect(start).toBeDisabled();
		await page.fill('#plan .own input', '12');
		await start.click();
		await expect.poll(async () => (await kept(page)).pace).toBe(12);
	});

	test('what is due leads from page to page, and how it went is said once @every', async ({ app, page }) => {
		await clock(page);
		await begin(app, planOf([603, 604], [590]));
		await expect(line(page)).toHaveText('Today: pages 603–604 and 1 weak page');
		await line(page).click();
		await shot(page, 'today');
		await page.locator('#plan .main').click();
		await expect(page.locator('#find')).toBeHidden();
		await byHand(app, page, 603);
		await app.plus();
		await app.wait(700);
		await page.locator('.page[data-p="604"] .w.hid').first().click();
		await app.wait(200);
		await page.locator('.page[data-p="604"] .w.hid').nth(1).click();
		await byHand(app, page, 604);
		await app.plus();
		await expect.poll(app.pageNumber, 'the weak page, far back').toBe(590);
		await byHand(app, page, 590);
		await app.plus();

		const ending = page.locator('#ending');
		await expect(ending).toContainText('2 pages went well.');
		await expect(ending.locator('select[data-p]')).toHaveCount(1);
		await expect(ending.locator('select[data-p="604"]')).toHaveValue('shaky');
		await expect(ending).toContainText('2 words you asked for');
		await ending.locator('.other').selectOption('603');
		await ending.locator('select[data-p="603"]').selectOption('weak');
		await shot(page, 'ending');
		await ending.locator('.keep').click();
		await expect(ending).toHaveCount(0);
		await expect(page.locator('#find'), 'back to the plan it came from').toBeVisible();
		await expect(line(page)).toHaveText('Today is done');
		const { pages } = await kept(page);
		expect(pages['603'], 'weak: back tomorrow').toEqual([
			2,
			[0, DAY + 1],
			[
				[DAY - 30, 0, 0],
				[DAY, 1, 2],
			],
		]);
		expect(pages['604'].slice(0, 2), 'shaky: waits for the rotation').toEqual([1, 0]);
		expect(pages['590'].slice(0, 2), 'on to its second return').toEqual([0, [1, DAY + 3]]);
	});

	test('what is not finished waits, and what was recited is asked about later', async ({ app, page }) => {
		await clock(page);
		await begin(app, planOf([603, 604]));
		await line(page).click();
		await page.locator('#plan .main').click();
		await byHand(app, page, 603);
		// the page is put away, and never comes back
		await page.evaluate(() => {
			Object.defineProperty(document, 'hidden', { value: true, configurable: true });
			document.dispatchEvent(new Event('visibilitychange'));
		});
		await page.goto('/');
		await app.ready('112:1');
		await app.choose('find');
		await expect(line(page)).toHaveText('How did it go? 1 page');
		await line(page).click();
		await page.locator('#ending .later').click();
		await expect(line(page)).toHaveText('How did it go? 1 page');
		await line(page).click();
		await page.locator('#ending .keep').click();
		await expect(line(page)).toHaveText('Today: 1 page left of pages 603–604');
	});

	test('going home leaves murājaʿah open, and it is asked about once it is over @every', async ({
		app,
		page,
	}) => {
		await clock(page);
		await begin(app, planOf([603, 604]));
		await line(page).click();
		await page.locator('#plan .main').click();
		await byHand(app, page, 603);
		await page.goBack();
		await expect(line(page), 'it is not over').toHaveText('Today: pages 603–604');
		await page.goForward();
		await expect(page.locator('#find')).toBeHidden();
		await expect(page.locator('.page[data-p="603"] .w').first(), 'still revealed').toBeVisible();
		await expect(page.locator('.page[data-p="603"] .w.hid')).toHaveCount(0);
		await page.click('#bar [data-s="0"]');
		await expect(page.locator('#ending')).toContainText('1 page went well.');
		await page.locator('#ending .keep').click();
		await expect(line(page), 'back to the plan').toHaveText('Today: 1 page left of pages 603–604');
	});

	test('back puts away the question, and leaves what is under it @every', async ({ app, page }) => {
		await clock(page);
		await begin(app, planOf([603, 604]));
		await line(page).click();
		await page.getByRole('button', { name: 'Recited elsewhere' }).click();
		const ending = page.locator('#ending');
		await expect(ending).toBeVisible();
		await page.goBack();
		await expect(ending).toHaveCount(0);
		await app.wait(300);
		await expect(page.locator('#plan h1'), 'the plan is still there').toHaveText('Today');

		await page.locator('#plan .main').click();
		await byHand(app, page, 603);
		await page.click('#bar [data-s="0"]');
		await expect(ending).toBeVisible();
		await page.goBack();
		await expect(ending).toHaveCount(0);
		await app.wait(300);
		await expect(page.locator('#find'), 'and so is the page').toBeHidden();
		expect(await app.pageNumber()).toBe(603);
		await page.goBack();
		await expect(line(page), 'then back leads home').toHaveText('How did it go? 1 page');
	});

	test('recited elsewhere, all of it or up to a page', async ({ app, page }) => {
		await begin(app, planOf([600, 601, 602, 603, 604], [590]));
		await line(page).click();
		await page.getByRole('button', { name: 'Recited elsewhere' }).click();
		const reach = page.locator('#ending select').first();
		await expect(reach.locator('option')).toHaveText([
			'all that’s due (6 pages)',
			...[600, 601, 602, 603, 604].map((p) => `up to page ${p}`),
		]);
		await page.locator('#ending .later').click();
		await expect(page.locator('#plan h1'), 'said nothing, kept nothing').toHaveText('Today');
		expect((await kept(page)).pages['600'][2]).toHaveLength(1);
		await page.getByRole('button', { name: 'Recited elsewhere' }).click();
		await reach.selectOption({ label: 'up to page 602' });
		await page.locator('#ending .keep').click();
		await expect(page.locator('#plan li').first()).toContainText('pages 603–604');
		expect((await kept(page)).pages['602'][2].at(-1)).toEqual([DAY, 2, 0]);
	});

	test('the map tells of a page, and back leads home @every', async ({ app, page }) => {
		await begin(app, planOf([603, 604], [590]));
		await line(page).click();
		await page.getByRole('button', { name: 'Map', exact: true }).click();
		await expect(page.locator('#plan .map button')).toHaveCount(604);
		await page.locator('#plan .map [data-p="590"]').click();
		await expect(page.locator('#plan .detail')).toContainText('weak · comes back today');
		await expect(page.locator('#plan .detail li')).toHaveCount(1);
		await page.locator('#plan .map [data-p="590"]').press('ArrowLeft');
		await page.keyboard.press('Enter');
		await expect(page.locator('#plan .detail')).toContainText('Not in your plan');
		await shot(page, 'map');
		await page.goBack();
		await expect(page.locator('#plan')).toHaveCount(0);
		await expect(page.locator('#find')).toBeVisible();
		await page.goForward();
		await expect(page.locator('#plan h1')).toHaveText('Map');
		await page.keyboard.press('Escape');
		await expect(page.locator('#plan')).toHaveCount(0);
		await page.click('#find .resume');
		await expect(page.locator('#find')).toBeHidden();
	});

	test('Voice mode takes what is due, and leaves what was chosen there before', async ({ app, page }) => {
		const voice = {
			act: 'listen',
			unit: 'juz',
			from: 2,
			to: 3,
			a0: 1,
			a1: 1,
			count: 5,
			len: 5,
			lenUnit: 'ayah',
		};
		await begin(app, planOf([602, 603], [590]), { voice });
		await line(page).click();
		await page.getByRole('button', { name: 'Hear me without the page' }).click();
		await expect(page.locator('#voice select[aria-label="What"]')).toHaveValue('drill');
		await expect(page.locator('#voice .say')).toContainText('602');
		await expect(page.locator('#voice .say')).toContainText('603');
		await page.locator('#voice .v-close').click();
		await expect(page.locator('#voice')).toHaveCount(0);
		await expect(page.locator('#ending'), 'nothing was recited').toHaveCount(0);
		expect(await app.pageNumber()).toBe(602);
		expect((await app.prefs()).voice).toEqual(voice);
	});

	test('without a plan murājaʿah ends as it did', async ({ app, page }) => {
		await clock(page);
		await app.open({ page: 604, lang: 'en' }, undefined, '112:1');
		await app.choose('review');
		await byHand(app, page, 604);
		await page.click('#bar [data-s="0"]');
		await app.wait(400);
		await expect(page.locator('#ending')).toHaveCount(0);
		expect(await kept(page)).toBeNull();
	});

	test('from the settings over the mushaf, and back to the page @every', async ({ app, page }) => {
		await begin(app, undefined, { home: false });
		const row = page.locator('#plan-open');
		const plan = page.locator('#plan');
		await app.choose('settings');
		await expect(row).toContainText('Plan your review');
		await shot(page, 'settings-none');
		await row.click();
		await expect(page.locator('#settings')).toBeHidden();
		await page.click('#plan .tiles [data-n="30"]');
		await page.locator('#plan .main').click();
		await expect(plan).toHaveCount(0);
		await expect(page.locator('#find'), 'back on the page').toBeHidden();
		expect(await app.pageNumber()).toBe(9);

		await app.choose('settings');
		await expect(row).toContainText('Today: ');
		await shot(page, 'settings-plan');
		await row.click();
		await page.getByRole('button', { name: 'Map', exact: true }).click();
		await page.goBack();
		await expect(plan).toHaveCount(0);
		await expect(page.locator('#find')).toBeHidden();
		await page.goForward();
		await expect(page.locator('#plan h1')).toHaveText('Map');
		await page.reload();
		await expect(page.locator('#plan h1')).toHaveText('Map');
		await page.keyboard.press('Escape');
		await expect(plan).toHaveCount(0);
		await expect(page.locator('#find')).toBeHidden();

		// reciting from it leaves one mushaf over home
		await app.choose('settings');
		await row.click();
		await page.locator('#plan .main').click();
		await expect.poll(app.pageNumber).toBe(582);
		await expect(page.locator('.page[data-p="582"] .w.hid').first()).toBeVisible();
		await app.choose('settings');
		await row.click();
		await expect(page.locator('#plan h1')).toHaveText('Today');
		await page.getByRole('button', { name: 'Hear me without the page' }).click();
		await expect(page.locator('#voice .say')).toContainText('582');
		await app.wait(300);
		await page.goBack();
		await expect(page.locator('#voice')).toHaveCount(0);
		await expect(page.locator('#find')).toBeHidden();
		await page.goBack();
		await expect(page.locator('#find')).toBeVisible();
	});

	test('closing Voice mode asks how it went, and goes on asking', async ({ app, page }) => {
		const misses = { peeks: 0, words: 0, sounds: 0 };
		const waiting = [{ p: 603, day: DAY, how: 'heard', misses }];
		await begin(app, planOf([603, 604]), { home: false }, { 'itqaan-recited': waiting });
		await app.choose('voice');
		await page.locator('#voice .v-close').click();
		await expect(page.locator('#voice')).toHaveCount(0);
		await app.wait(400);
		await expect(page.locator('#ending')).toBeVisible();
	});

	test('it is saved to a file, cleared, and brought back', async ({ app, page }) => {
		const plan = planOf([603, 604], [590], 7);
		await begin(app, plan);
		await page.click('#find form button[aria-label="Settings"]');
		const row = page.locator('#plan-file');
		await shot(page, 'settings');
		const [saved] = await Promise.all([
			page.waitForEvent('download'),
			row.getByText('Save', { exact: true }).click(),
		]);
		const file = readFileSync(await saved.path());
		expect(JSON.parse(String(file)).pages).toEqual(plan.pages);
		await row.getByText('Clear').click();
		await row.locator('button').last().click();
		await expect(row.getByText('Save', { exact: true })).toHaveCount(0);
		const give = (buffer: Buffer) =>
			row.locator('input').setInputFiles({ name: 'plan.json', mimeType: 'application/json', buffer });
		await give(Buffer.from('{"hello":1}'));
		await expect(row).toContainText('That isn’t a plan saved by itqaan');
		await give(file);
		await expect(row).toContainText('Your plan is back');
		expect((await kept(page)).pages).toEqual(plan.pages);
	});

	for (const lang of ['ar', 'id'])
		test(`the screens in another language: ${lang}`, async ({ app, page }) => {
			await begin(app, planOf([603, 604], [590]), { lang, theme: lang === 'ar' ? 'dark' : '' });
			await shot(page, `home-${lang}`);
			await line(page).click();
			await shot(page, `today-${lang}`);
			await page.locator('#plan .go-on .quiet').nth(-2).click();
			await page.locator('#plan .map [data-p="590"]').click();
			await shot(page, `map-${lang}`);
			await page.locator('#plan .top button').click();
			await page.locator('#plan .go-on .quiet', { has: page.locator('small') }).click();
			await page.locator('#ending .other').selectOption('603');
			await shot(page, `ending-${lang}`);
			expect(await page.locator('#ending').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
		});
});

test.describe('on a computer', () => {
	test.use(desk);
	test('in an open book only the page that is due is asked for', async ({ app, page }) => {
		await clock(page);
		await begin(app, planOf([601], [590]));
		await line(page).click();
		await shot(page, 'today-desk');
		await page.locator('#plan .main').click();
		await byHand(app, page, 601);
		await app.plus();
		await expect.poll(() => app.page.locator('.page[data-p="590"] .w.hid').first().isVisible()).toBe(true);
		await expect(page.locator('.page[data-p="590"]')).toBeInViewport();
	});
});

test('the name of every sura stays inside its tile', async ({ app, page }) => {
	for (const width of [320, 360, 390, 1100]) {
		await page.setViewportSize({ width, height: 800 });
		if (width === 320) {
			await begin(app);
			await line(page).click();
			await page.locator('#plan .seg input[value="sura"] + span').click();
		}
		const out = await page.locator('#plan .tiles button').evaluateAll((tiles) =>
			tiles
				.filter((e) => {
					const range = document.createRange();
					range.selectNodeContents(e);
					const [ink, tile] = [range.getBoundingClientRect(), e.getBoundingClientRect()];
					return ink.right > tile.right || ink.left < tile.left || e.scrollWidth > e.clientWidth;
				})
				.map((e) => e.textContent.trim()),
		);
		expect(out, `${width} wide`).toEqual([]);
	}
});
