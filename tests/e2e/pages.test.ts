// The pages against the reference pictures in tests/e2e/reference, which were taken from the prototype.
import { expect, phone, test } from './app.ts';

test.use(phone);
const PAGES = [1, 2, 7, 9, 21, 64, 452, 575];
const LOOKS: Record<string, { theme: string; tajwid?: boolean }> = {
	day: { theme: 'light' },
	night: { theme: 'dark' },
	tajwid: { theme: 'light', tajwid: true },
	'tajwid-night': { theme: 'dark', tajwid: true },
};
for (const [look, prefs] of Object.entries(LOOKS))
	test(`pages by ${look}`, async ({ app, page }) => {
		await app.open(prefs);
		for (const p of PAGES) {
			await page.evaluate((n) => {
				const m = document.getElementById('mushaf')!;
				const e = document.querySelector(`.page[data-p="${n}"]`)!;
				m.scrollTo({
					left: m.scrollLeft + e.getBoundingClientRect().right - m.getBoundingClientRect().right,
					behavior: 'instant',
				});
			}, p);
			await page.waitForSelector(`.page[data-p="${p}"][data-full] .w`);
			await app.wait(250);
			// a stretched line may round one word to the next pixel, depending on how far along the page is
			await expect.soft(page).toHaveScreenshot(`${look}-${p}.png`, { maxDiffPixels: prefs.tajwid ? 400 : 0 });
		}
	});
