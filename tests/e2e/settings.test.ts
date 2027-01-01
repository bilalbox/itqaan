import { desk, expect, phone, test } from './app.ts';

test.describe('on a phone', () => {
	test.use(phone);

	test('every setting takes hold and is kept @every', async ({ app, page }) => {
		await app.open();
		await app.choose('settings');
		const settings = page.locator('#settings');
		await page.locator('[name=tajwid]').click();
		expect(await settings.evaluate((e) => e.scrollWidth <= e.clientWidth), 'no sideways scroll').toBe(true);
		await page.locator('[name=lang][value=en] + span').click();
		await expect(page.locator('#settings-title')).toHaveText('Settings');
		await expect(page.locator('.sources dl'), 'the sources are folded away').toBeHidden();
		await page.locator('.sources summary').click();
		await expect(page.locator('.sources dl')).toBeVisible();
		await expect(page.locator('.sources'), 'the sources').toContainText(
			'King Fahd Glorious Quran Printing Complex',
		);
		await page.mouse.click(195, 60);
		await app.wait(500);
		await expect(settings, 'a tap outside closes').toBeHidden();
		await expect(app.strip()).toHaveCount(0);
		await app.hold('2:60', 8);
		await expect(app.surface()).toBeVisible();
		await page.reload();
		await app.ready();
		expect(await app.prefs()).toMatchObject({ lang: 'en', tajwid: true });
		expect(
			await page.evaluate(() => getComputedStyle(document.querySelector('.page[data-p="9"] .l')!).fontFamily),
		).toMatch(/^"?T9/);
	});

	test('the notes open on the facet last looked at', async ({ app, page }) => {
		await app.open();
		await app.hold('2:60', 8);
		expect(await app.tab()).toBe('word');
		await page.click('[data-f=similar][role=tab]');
		await app.wait(600);
		await app.escape();
		await app.hold('2:58', 5);
		expect(await app.tab()).toBe('similar');
		await page.click('[data-f=ayah][role=tab]');
		await app.wait(600);
		await app.escape();
		await app.hold('2:59', 3);
		expect(await app.tab()).toBe('ayah');
		await app.escape();
		await app.hold('2:59', -1);
		expect(await app.tab(), 'an ayah number is about the ayah').toBe('ayah');
	});

	test('the test never shows the colours, nor the masked letters', async ({ app, page }) => {
		await app.open({ tajwid: true, theme: 'dark' });
		await app.choose('test');
		await app.wait(400);
		const masked = await page
			.locator('.w.mask i')
			.evaluateAll((e) => e.map((i) => [getComputedStyle(i).opacity, getComputedStyle(i).fontFamily]));
		expect(masked.length).toBeGreaterThan(0);
		for (const [opacity, font] of masked) {
			expect(opacity).toBe('0');
			expect(font).toMatch(/^"?P\d/);
		}
	});

	test('sounds while listening: off at first, and each can be heard', async ({ app, page }) => {
		await page.setViewportSize({ width: 360, height: 780 });
		await app.hearTones();
		await app.open({ lang: 'id' });
		await app.choose('settings');
		await expect(page.locator('[name=cues][value=silent]')).toBeChecked();
		await expect(page.locator('#cues')).toHaveCount(0);
		await page.locator('[name=cues][value=pings] + span').click();
		await page.click('[data-cue=swap]');
		expect(await app.tones()).toBe('587 466 587');
		expect(
			await page.locator('#settings').evaluate((e) => e.scrollWidth <= e.clientWidth),
			'no sideways scroll',
		).toBe(true);
		const names = page.locator('.seg:has([name=cues]) span');
		expect(
			await names.evaluateAll((e) => e.map((x) => x.scrollWidth <= x.parentElement!.clientWidth)),
			'the names fit',
		).toEqual([true, true, true]);
		expect((await app.prefs()).cues).toBe('pings');
		await page.locator('[name=cues][value=reciter] + span').click();
		await expect(page.locator('#cues'), 'its pings can be heard too').toBeVisible();
		expect((await app.prefs()).cues).toBe('reciter');
	});

	test('repeating a page after Prompt me: off at first, kept, and its sound can be heard with the others silent', async ({
		app,
		page,
	}) => {
		await app.hearTones();
		await app.open({ lang: 'en' });
		await app.choose('settings');
		const repeat = page.getByRole('switch', { name: 'Repeat a page after Prompt me' });
		await expect(repeat).not.toBeChecked();
		await repeat.click();
		expect((await app.prefs()).repeat).toBe(true);
		await expect(page.locator('#cues button')).toHaveText(['Repeat the page']);
		await page.click('[data-cue=again]');
		expect(await app.tones()).toBe('784 659 523');
	});

	test('the hint is there until the first long press', async ({ app, page }) => {
		await app.open({ held: false });
		await expect(page.locator('#hint')).toBeVisible();
		await app.hold('2:58', 1);
		await expect(page.locator('#hint')).toHaveCount(0);
		await page.reload();
		await app.ready();
		await expect(page.locator('#hint')).toHaveCount(0);
	});

	test('Indonesian: the interface and the tafsir', async ({ app, page }) => {
		await page.setViewportSize({ width: 360, height: 780 });
		await app.open();
		await app.choose('settings');
		await page.locator('[name=lang][value=id] + span').click();
		await expect(page.locator('#settings-title')).toHaveText('Pengaturan');
		expect(
			await page.locator('#settings').evaluate((e) => e.scrollWidth <= e.clientWidth),
			'no sideways scroll',
		).toBe(true);
		await app.escape();
		await app.hold('2:58', 5);
		await expect(page.locator('.pane[data-f=word]')).toContainText('Arti kata');
		await expect(page.locator('.en-gloss')).toHaveCount(0);
		await page.click('[data-f=ayah][role=tab]');
		await expect(page.locator('.pane[data-f=ayah] .body[lang=id]')).toContainText(
			'Ingatlah salah satu nikmat',
		);
		await page.goto('/privacy/');
		await expect(page.locator('h1:visible')).toHaveText('Privasi');
	});

	test('Indonesian: when its tafsir cannot load, the Arabic stands in and says so', async ({ app, page }) => {
		await page.context().route('**/data/id/*', (r) => r.abort());
		await app.open({ lang: 'id', facet: 'ayah' });
		await app.hold('2:58', 5);
		await expect(page.locator('.pane[data-f=ayah]')).toContainText('gagal dimuat');
		await expect(page.locator('.pane[data-f=ayah] .body[lang=ar]').first()).toBeVisible();
	});

	test('says which version it is, the app’s too, and copies what a report needs', async ({ app, page }) => {
		await page.addInitScript(() => {
			const w = window as unknown as { copied: string };
			Object.defineProperty(navigator, 'clipboard', {
				value: {
					writeText: async (x: string) => {
						w.copied = x;
					},
				},
			});
			Object.assign(window, { Shell: { listening: () => false, version: () => '0.2 (7)' } });
		});
		await app.open({ lang: 'en' });
		await app.choose('settings');
		await expect(page.locator('#version bdi')).toHaveText(/^itqaan \d{4}-\d\d-\d\d.* · Android 0\.2 \(7\)$/);
		await expect(page.locator('#app-update'), 'an older app').toContainText('A newer Android app');
		await page.click('#version button');
		await expect(page.locator('#version button')).toHaveText('Copied');
		const copied = await page.evaluate(() => (window as unknown as { copied: string }).copied);
		expect(copied).toContain('Android 0.2 (7)');
		expect(copied).toContain('Mozilla/');
	});

	test('an older app glows, and updates itself where it can, or else by hand', async ({ app, page }) => {
		await page.addInitScript(() => {
			const w = window as unknown as { asked: number };
			w.asked = 0;
			const Shell = { listening: () => false, version: () => '0.3 (7)', update: () => void w.asked++ };
			Object.assign(window, { Shell });
		});
		const told = (how: string) =>
			page.evaluate((detail) => dispatchEvent(new CustomEvent('itqaan-update', { detail })), how);
		await app.open({ lang: 'en' });
		const { width, height } = page.viewportSize()!;
		await page.mouse.click(width / 2, height - 22);
		await expect(page.locator('#strip .glows')).toHaveAttribute(
			'aria-label',
			'Settings: A newer Android app is available',
		);
		await page.click('#strip [data-a=settings]');
		const offer = page.locator('#app-update');
		await offer.locator('button').click();
		await expect(offer.locator('button')).toBeDisabled();
		await expect(offer.locator('button')).toHaveText('Updating…');
		await told('asking');
		await expect(
			offer.locator('button'),
			'Android’s question may be lost: it can be asked again',
		).toBeEnabled();
		await told('declined');
		await offer.locator('button').click();
		expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(2);
		await told('failed');
		await expect(offer).toContainText('The update didn’t work.');
		await expect(offer.locator('a')).toHaveAttribute('href', /itqaan\.apk$/);
		for (const lang of ['ar', 'id', 'en']) {
			await page.locator(`[name=lang][value=${lang}] + span`).click();
			const settings = page.locator('#settings');
			expect(await settings.evaluate((e) => e.scrollWidth <= e.clientWidth), 'no sideways scroll').toBe(true);
		}
		if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/app-update.png` });
	});

	test.describe('in a browser on Android', () => {
		test.use({
			userAgent:
				'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36',
		});

		test('the Android app is offered, in each language', async ({ app, page }) => {
			await app.open();
			await app.choose('settings');
			const offer = page.locator('#app-offer');
			for (const [lang, get] of [
				['ar', 'نزّل'],
				['id', 'Unduh'],
				['en', 'Download'],
			]) {
				await page.locator(`[name=lang][value=${lang}] + span`).click();
				await expect(offer.locator('a')).toHaveText(get);
				const settings = page.locator('#settings');
				expect(await settings.evaluate((e) => e.scrollWidth <= e.clientWidth), 'no sideways scroll').toBe(
					true,
				);
			}
			await expect(offer.locator('a')).toHaveAttribute('href', /releases\/latest\/download\/itqaan\.apk$/);
		});
	});

	test('the Android app is not offered elsewhere, nor in the app when it is the newest', async ({
		app,
		page,
	}) => {
		await app.open();
		await app.choose('settings');
		await expect(page.locator('#version')).toBeAttached();
		await expect(page.locator('#app-offer')).toHaveCount(0);
		await page.addInitScript(() => {
			Object.assign(window, { Shell: { listening: () => false, version: () => '0.2 (100, abc)' } });
		});
		await page.reload();
		await app.ready();
		await app.choose('settings');
		await expect(page.locator('#version bdi')).toContainText('Android 0.2 (100');
		await expect(page.locator('#app-offer, #app-update')).toHaveCount(0);
	});

	test('privacy follows the language chosen', async ({ app, page }) => {
		await app.open({ lang: 'en', theme: 'dark' });
		await app.choose('settings');
		await page.locator('.about a').click();
		await expect(page.locator('h1:visible')).toHaveText('Privacy');
		await expect(page.locator('article[lang=ar]')).toBeHidden();
	});
});

test.describe('on a computer', () => {
	test.use(desk);
	test('by keyboard', async ({ app, page }) => {
		await app.open();
		await app.choose('settings');
		await page.keyboard.press('Tab');
		await page.keyboard.press('Tab');
		await page.keyboard.press('ArrowLeft');
		await app.wait(300);
		await expect(page.locator('#settings')).toHaveAttribute('lang', 'en');
		await expect(page.locator('#settings'), 'arrows do not turn the page').toBeVisible();
		await page.keyboard.press('Escape');
		await expect(page.locator('#settings')).toBeHidden();
		expect(await app.pageNumber()).toBe(9);
	});
});

test.describe('with Quran Lab stood in for', () => {
	test.use({ serviceWorkers: 'block' }); // or it would fetch the loader past the stand-in

	test("Quran Lab's sharing switch speaks the language of the settings, not the browser's", async ({
		app,
		page,
	}) => {
		// like the SDK's own element: drawn when it gets its client and when it is put in the page, never when lang changes
		const fakeSdk = `
			customElements.define('quranlab-sharing-settings', class extends HTMLElement {
				set client(c) { this.c = c; this.render(); }
				connectedCallback() { this.render(); }
				render() { if (this.c) this.textContent = 'sharing in ' + (this.getAttribute('lang') || navigator.language); }
			});
			window.QuranLab = { TajweedClient: { create: async () => ({ sharing: { isAvailable: true } }) } };
		`;
		await page.route(/quranlab\.ai/, (r) =>
			r.fulfill({ body: fakeSdk, contentType: 'application/javascript' }),
		);
		await app.open({ listened: true });
		await app.choose('settings');
		const sharing = page.locator('quranlab-sharing-settings');
		await expect(sharing).toHaveText('sharing in ar');
		for (const lang of ['id', 'en', 'ar']) {
			await page.locator(`[name=lang][value=${lang}] + span`).click();
			await expect(sharing).toHaveText(`sharing in ${lang}`);
		}
	});
});

test.describe('in two tabs', () => {
	test.use(phone);
	test('what is chosen in one tab is so in the other, and each keeps its page @every', async ({
		app,
		page,
		context,
	}) => {
		await app.open({ lang: 'en' });
		const other = await context.newPage();
		await other.goto('/');
		await other.waitForSelector('.w[data-k="2:58"]');
		await page.bringToFront();
		await app.choose('settings');
		await page.locator('#settings input[name=theme][value=dark]').check({ force: true });
		await page.locator('#settings input[name=lang][value=id]').check({ force: true });
		await expect(other.locator('html')).toHaveAttribute('data-theme', 'dark');
		await expect(other.locator('.w[data-k="2:58"]').first(), 'and its page is drawn again').toBeAttached();
		await other.bringToFront();
		await other.keyboard.press('ArrowLeft');
		await expect.poll(async () => (await app.prefs()).page).toBe(10);
		expect(await app.prefs()).toMatchObject({ theme: 'dark', lang: 'id' });
		expect(await app.pageNumber()).toBe(9);
	});
});

test.describe('however it is shown', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('with text twice as large, no choice in the settings covers another, or its name', async ({
		app,
		page,
	}) => {
		await app.open();
		await app.choose('settings');
		await page.addStyleTag({ content: 'html { font-size: 200% }' });
		for (const lang of ['ar', 'en', 'id']) {
			await page.locator(`[name=lang][value=${lang}] + span`).click();
			const over = await page.locator('#settings [role=radiogroup]').evaluateAll((rows) =>
				rows.flatMap((row) => {
					const ink = [...row.querySelectorAll('span')]
						.filter((e) => !e.querySelector('span'))
						.map((e) => {
							const range = document.createRange();
							range.selectNodeContents(e);
							return { text: e.textContent, r: range.getBoundingClientRect() };
						});
					return ink.flatMap((a, i) =>
						ink
							.slice(i + 1)
							.filter(
								(b) =>
									Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 &&
									Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 12,
							)
							.map((b) => `${a.text} / ${b.text}`),
					);
				}),
			);
			expect(over, lang).toEqual([]);
		}
	});

	test('in the colours of the system, on and off, and what is chosen, are told apart', async ({
		app,
		page,
	}) => {
		await page.emulateMedia({ forcedColors: 'active' });
		await app.open({ lang: 'en' });
		await app.choose('settings');
		const ground = (s: string) =>
			page
				.locator(s)
				.first()
				.evaluate((e) => getComputedStyle(e).backgroundColor);
		expect(await ground('[role=switch]:checked')).not.toBe(await ground('[role=switch]:not(:checked)'));
		expect(await ground('.seg label:has(:checked)')).not.toBe(await ground('.seg label:not(:has(:checked))'));
	});
});
