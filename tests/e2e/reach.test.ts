// The mushaf without a finger: by keyboard, with a screen reader, with large text and on a phone on its side.
import type { Page } from '@playwright/test';
import { desk, expect, phone, test } from './app.ts';

const focused = (page: Page) =>
	page.evaluate(() => {
		const e = document.activeElement as HTMLElement;
		return e.dataset.k
			? `${e.dataset.k}/${e.dataset.w}`
			: (e.dataset.a ?? e.dataset.f ?? (e.id || e.tagName));
	});
/** what a screen reader finds of an ayah */
const read = (page: Page, k: string) => page.locator(`.aloud p[data-k="${k}"] > span`).innerText();
const tabTo = async (page: Page, what: string) => {
	for (let i = 0; i < 12 && (await focused(page)) !== what; i++) await page.keyboard.press('Tab');
	expect(await focused(page)).toBe(what);
};

test.describe('by keyboard', () => {
	test.use(desk);

	test('from word to word, to the notes and back @every', async ({ app, page }) => {
		await app.open({ lang: 'en' });
		await tabTo(page, '2:58/0');
		await page.keyboard.press('ArrowLeft');
		expect(await focused(page)).toBe('2:58/1');
		await page.keyboard.press('ArrowDown');
		expect(await focused(page)).not.toBe('2:58/1');
		await page.keyboard.press('ArrowUp');
		await page.keyboard.press('Home');
		await page.keyboard.press('Enter');
		await expect(app.surface()).toBeFocused();
		await app.wait(500);

		await tabTo(page, 'word');
		await page.keyboard.press('ArrowRight');
		expect(await app.tab()).toBe('ayah');
		expect(await focused(page)).toBe('ayah');
		await expect(page.locator('#pane-ayah')).not.toHaveAttribute('inert');
		await expect(page.locator('#pane-word')).toHaveAttribute('inert');
		await page.keyboard.press('ArrowLeft');
		expect(await app.tab()).toBe('word');
		expect(await app.pageNumber(), 'the page did not turn').toBe(9);
		await app.escape();
		await expect(app.surface()).toBeHidden();
		expect(await focused(page), 'back at the word').toBe('2:58/0');
	});

	test('the arrows lead onto the next page and back', async ({ app, page }) => {
		await app.open();
		await tabTo(page, '2:58/0');
		await page.keyboard.press('ArrowRight');
		await app.wait(900);
		expect(await focused(page), 'back is into the end of the page before').toBe('2:57/-1');
		await page.keyboard.press('ArrowLeft');
		await app.wait(900);
		expect(await focused(page)).toBe('2:58/0');
	});

	test('an open book is come into on its right, whichever page was drawn first', async ({ app, page }) => {
		await page.route('**/data/p9.json', async (r) => {
			await new Promise((f) => setTimeout(f, 700));
			await r.continue();
		});
		await app.open();
		await tabTo(page, '2:58/0');
	});

	test('the menu, murājaʿah and the test', async ({ app, page }) => {
		await app.open({ lang: 'en' });
		await tabTo(page, 'menu');
		await expect(page.locator('#menu')).toBeInViewport({ ratio: 1 });
		await page.keyboard.press('Enter');
		await expect(app.strip()).toBeVisible();
		expect(await focused(page)).toBe('review');
		await page.keyboard.press('Enter');
		await app.wait(450);
		expect(await focused(page), 'the strip is gone: back to the page').toBe('2:58/0');

		await page.keyboard.press('Enter');
		await app.wait(300);
		expect(await app.inked(app.word('2:58', 0)), 'a hidden word is shown').toBe(true);
		await app.wait(2100);
		expect(await app.inked(app.word('2:58', 0))).toBe(false);
		await page.keyboard.press(' ');
		await app.wait(300);
		expect(await app.count('.hid[data-k="2:58"]'), 'space reveals the ayah').toBe(0);

		await tabTo(page, 'menu');
		await page.keyboard.press('Enter');
		await page.keyboard.press('Tab');
		await page.keyboard.press('Enter');
		await app.wait(450);
		await page.locator('.w.mask').first().waitFor();
		for (let i = 0; i < 150 && !(await page.locator('.w.mask:focus').count()); i++)
			await page.keyboard.press('ArrowLeft');
		const asked = await focused(page);
		await page.keyboard.press('Enter');
		await expect(app.chooser().locator('.opt').first()).toBeFocused();
		await app.escape();
		await expect(app.chooser()).toBeHidden();
		expect(await focused(page)).toBe(asked);
	});

	test('settings give the focus back to the page', async ({ app, page }) => {
		await app.open();
		await tabTo(page, 'menu');
		await page.keyboard.press('Enter');
		await page.locator('#strip [data-a=settings]').focus();
		await page.keyboard.press('Enter');
		await expect(page.locator('#settings')).toBeVisible();
		await app.escape();
		await expect(page.locator('#settings')).toBeHidden();
		expect(await focused(page)).toBe('2:58/0');
	});

	test('without Tab the arrows still turn the page', async ({ app, page }) => {
		await app.open();
		await app.hold('2:58', 0);
		await app.escape();
		await page.keyboard.press('ArrowLeft');
		await expect.poll(app.pageNumber).toBe(11);
	});
});

test.describe('to a screen reader', () => {
	test.use(phone);

	test('words are words, and what is hidden stays hidden @every', async ({ app, page }) => {
		await app.open({ lang: 'en' });
		expect(await read(page, '2:58')).toMatch(/^وَإِذۡ قُلۡنَا/);
		const seen = () => page.locator('#mushaf').ariaSnapshot();
		const bare = await seen();
		expect(bare, 'no signs of the page fonts').not.toMatch(/[\uE000-\uF8FF\uFB50-\uFBFF\uFC00-\uFDFF]/);
		expect(bare, 'only the page on screen').not.toContain('Ayah 62');

		await app.choose('review');
		expect(await read(page, '2:58')).toBe('hidden');
		await expect(app.word('2:58', 0)).toHaveAttribute('aria-label', 'hidden, Ayah 58');
		expect(await seen(), 'nothing is given away').not.toContain('قُلۡنَا');

		await app.word('2:58', 1).click();
		await app.wait(200);
		expect(await read(page, '2:58')).toBe('hidden قُلۡنَا hidden');
		await app.wait(2200);
		expect(await read(page, '2:58')).toBe('hidden');

		const number = page.locator('.aloud p[data-k="2:58"] button');
		await expect(number).toHaveText('Ayah 58');
		await number.evaluate((e: HTMLElement) => e.click());
		await app.wait(200);
		expect(await read(page, '2:58'), 'its number reveals it').toMatch(/^وَإِذۡ قُلۡنَا/);
		expect(await read(page, '2:59')).toBe('hidden');
	});

	test('the test does not give its answers away', async ({ app, page }) => {
		await app.open({ lang: 'id' });
		await app.choose('test');
		const masked = await page
			.locator('.page[data-p="9"] .w.mask')
			.evaluateAll((e) => (e as HTMLElement[]).map((x) => [x.dataset.k!, Number(x.dataset.w)] as const));
		expect(masked.length).toBeGreaterThan(0);
		const words = await page.evaluate(async () => (await fetch('data/p9.json')).json());
		for (const k of new Set(masked.map((x) => x[0]))) {
			const hidden = new Set(masked.filter((x) => x[0] === k).map((x) => x[1]));
			const shown = words.v[k].w.filter((_: unknown, i: number) => !hidden.has(i));
			const said = (await read(page, k)).split(/\s+/).filter((x) => x !== 'tersembunyi');
			expect(said, k).toEqual(shown.flatMap((w: { t: string }) => w.t.split(/\s+/)));
		}
	});

	test('the language of the reader is named', async ({ app, page }) => {
		await app.open({ lang: 'en' });
		await app.hold('2:58', 2);
		for (const [k, v] of [
			['lang', 'en'],
			['dir', 'ltr'],
		])
			await expect(app.surface()).toHaveAttribute(k, v);
		await app.escape();
		await page.mouse.click(195, 822);
		await expect(app.strip()).toHaveAttribute('lang', 'en');
		await expect(app.strip()).toHaveAttribute('dir', 'ltr');
	});
});

for (const [lang, width, scale] of [
	['en', 320, 1],
	['id', 320, 1],
	['ar', 320, 1],
	['en', 393, 1.15],
	['en', 390, 2],
	['id', 390, 2],
] as const)
	test(`the strip is whole: ${lang}, ${width}px, text ×${scale}`, async ({ app, page }) => {
		await page.setViewportSize({ width, height: 844 });
		await app.open({ lang });
		await page.addStyleTag({ content: `html{font-size:${scale * 100}%}` });
		await page.mouse.click(width / 2, 822);
		await expect(app.strip()).toBeVisible();
		await app.wait(300);
		for (const b of await page.locator('#strip button').all()) {
			const r = (await b.boundingBox())!;
			expect(r.x, (await b.getAttribute('data-a')) ?? '').toBeGreaterThanOrEqual(0);
			expect(r.x + r.width).toBeLessThanOrEqual(width);
			expect(r.y + r.height).toBeLessThanOrEqual(844);
		}
	});

test('on its side the page is wide, scrolls, and follows murājaʿah', async ({ app, page }) => {
	await page.setViewportSize({ width: 844, height: 390 });
	await app.open();
	const line = (await page.locator('.page[data-p="9"] .l').first().boundingBox())!;
	expect(line.width).toBeGreaterThan(500);
	const top = () => page.locator('.page[data-p="9"]').evaluate((e) => e.scrollTop);
	expect(await top()).toBe(0);
	await app.choose('review');
	for (let i = 0; i < 3; i++) await app.plus();
	await app.wait(500);
	expect(await top()).toBeGreaterThan(0);
	await expect(app.word('2:60', 0)).toBeInViewport({ ratio: 1 });
});

test('the open page comes before those beside it', async ({ app, page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const asked: string[] = [];
	page.on('request', (r) => {
		const p = /data\/p(\d+)\.json/.exec(r.url());
		if (p) asked.push(p[1]);
	});
	let free = () => {};
	const held = new Promise<void>((f) => {
		free = f;
	});
	await page.route('**/data/p9.json', async (r) => {
		await held;
		await r.continue();
	});
	const opened = app.open();
	await expect.poll(() => asked).toContain('9');
	await page.waitForTimeout(500);
	expect(new Set(asked)).toEqual(new Set(['9']));
	free();
	await opened;
	await expect.poll(() => new Set(asked).size).toBe(6);
});
