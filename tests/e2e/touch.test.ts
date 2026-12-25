// What fingers do, with real touch events.
import type { CDPSession } from '@playwright/test';
import { type App, desk, expect, phone, test } from './app.ts';

class Finger {
	private constructor(
		private app: App,
		private cdp: CDPSession,
	) {}
	static async on(app: App) {
		return new Finger(app, await app.page.context().newCDPSession(app.page));
	}
	send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
		this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
	async hold(k: string, i: number) {
		const { x, y } = await this.app.strike(this.app.word(k, i));
		await this.send('touchStart', x, y);
		await this.app.wait(420);
		await this.send('touchEnd');
		await this.app.wait(550);
	}
	async swipe(x1: number, y1: number, x2: number, y2: number, ms = 12) {
		await this.send('touchStart', x1, y1);
		for (let i = 1; i <= 8; i++) {
			await this.send('touchMove', x1 + ((x2 - x1) * i) / 8, y1 + ((y2 - y1) * i) / 8);
			await this.app.wait(ms);
		}
		await this.send('touchEnd');
		await this.app.wait(800);
	}
}
const tap = async (app: App, x: number, y: number) => {
	await app.page.touchscreen.tap(x, y);
	await app.wait(600);
};

test.describe('on a phone', () => {
	test.use({ ...phone, isMobile: true });

	test('turning pages', async ({ app }) => {
		await app.open();
		const finger = await Finger.on(app);
		expect(await app.pageNumber()).toBe(9);
		await finger.swipe(80, 400, 330, 405);
		expect(await app.pageNumber(), 'to the right is the next page').toBe(10);
		await finger.swipe(330, 400, 80, 405);
		expect(await app.pageNumber()).toBe(9);
		expect(await app.top(), 'a swipe raises nothing').toBeNull();
		expect((await app.prefs()).page, 'the page is remembered').toBe(9);
	});

	test('sheet: pull up, flick down, swipe between facets', async ({ app, page }) => {
		await app.open();
		const finger = await Finger.on(app);
		await finger.hold('2:60', 8);
		const low = (await app.top())!;
		expect(low).toBeGreaterThan(300);
		expect(low).toBeLessThan(800);
		await finger.swipe(195, low + 60, 195, low - 200);
		const full = (await app.top())!;
		expect(full).toBeLessThan(150);
		await finger.swipe(195, full + 15, 195, 840, 6);
		expect(await app.top(), 'a flick puts it away').toBeNull();

		await finger.hold('2:60', 8);
		const at = (await app.top())!;
		await finger.swipe(80, at + 90, 330, at + 92);
		expect(await app.tab()).toBe('ayah');
		expect(await app.pageNumber(), 'the page did not turn').toBe(9);
		await tap(app, 200, 60);
		expect(await app.top()).toBeNull();
		await expect(app.strip(), 'that tap only puts the notes away').toHaveCount(0);
		expect(page.url()).toMatch(/\/$/);
	});

	test('sliding the finger corrects the aim', async ({ app, page }) => {
		await app.open();
		const finger = await Finger.on(app);
		const a = await app.strike(app.word('2:60', 8));
		const b = await app.strike(app.word('2:60', 7));
		await finger.send('touchStart', a.x, a.y);
		await app.wait(450);
		await finger.send('touchMove', (a.x + b.x) / 2, a.y);
		await app.wait(60);
		await finger.send('touchMove', b.x, a.y);
		await app.wait(120);
		await finger.send('touchEnd');
		await app.wait(500);
		await expect(page.locator('.w.on')).toHaveAttribute('data-w', '7');
		expect(await app.pageNumber()).toBe(9);
	});

	test('card: stays on the screen when it grows', async ({ app, page }) => {
		await app.open({ notes: 'card' });
		const finger = await Finger.on(app);
		await finger.hold('2:61', 51);
		await page.locator('#surface summary').first().tap();
		await app.wait(500);
		const r = (await app.surface().boundingBox())!;
		expect(r.y).toBeGreaterThanOrEqual(0);
		expect(r.y + r.height).toBeLessThanOrEqual(844);
	});

	test('fold: opens in the page and closes without a trace', async ({ app, page }) => {
		await app.open({ notes: 'fold' });
		const finger = await Finger.on(app);
		await finger.hold('2:61', 55);
		expect(await app.top()).not.toBeNull();
		const { x, y } = await app.strike(app.word('2:61', 55));
		await tap(app, x, y);
		expect(await app.top()).toBeNull();
		expect(
			await page.locator('.l').evaluateAll((ls) => ls.every((l) => !(l as HTMLElement).style.transform)),
		).toBe(true);
		await finger.hold('2:58', 5);
		await finger.hold('2:58', 1);
		expect(await app.top(), 'another word keeps it open').not.toBeNull();
	});

	test('to a look-alike and back', async ({ app, page }) => {
		await app.open({ notes: 'fold' });
		await (await Finger.on(app)).hold('2:61', 51);
		await page.locator('.there').first().tap();
		await app.wait(1000);
		expect(await app.pageNumber()).toBe(64);
		await expect(page.locator('.w.arrive')).toHaveCount(3);
		await page.tap('#back');
		await app.wait(1000);
		expect(await app.pageNumber()).toBe(9);
		expect(await app.top()).not.toBeNull();
		expect((await app.prefs()).facet).toBe('similar');
	});

	test('the strip, English, and a tap outside the settings', async ({ app, page }) => {
		await app.open();
		await tap(app, 200, 790);
		await expect(app.strip()).toBeVisible();
		await expect(page.locator('html'), 'the tap does not go through to a button').toHaveAttribute(
			'data-theme',
			'',
		);
		await page.tap('[data-a=settings]');
		await app.wait(400);
		await page.locator('[name=lang][value=en] + span').tap();
		await tap(app, 195, 60);
		await expect(page.locator('#settings')).toBeHidden();
		await (await Finger.on(app)).hold('2:59', 2);
		await expect(page.locator('.pane[data-f=word] .en-gloss')).toBeVisible();
		await page.tap('[data-f=similar][role=tab]');
		await app.wait(700);
		await expect(page.locator('.pane[data-f=similar]')).toContainText('Rule');
	});
});

test.describe('on a computer', () => {
	test.use(desk);
	test('right-click raises the notes, arrows turn to the first page', async ({ app, page }) => {
		await app.open({ notes: 'card' });
		await page.locator('.w[data-k="2:62"][data-w="6"]').click({ button: 'right' });
		await app.wait(500);
		expect(await app.top()).not.toBeNull();
		await app.escape();
		for (let i = 0; i < 6; i++) {
			await page.keyboard.press('ArrowRight');
			await app.wait(450);
		}
		expect(await app.pageNumber()).toBe(1);
		await page.locator('.turn.next').click();
		await app.wait(700);
		expect(await app.pageNumber()).toBe(3);
	});
});
