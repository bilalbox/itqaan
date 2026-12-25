// The same through a real capture device: Chromium plays the recording into its own fake microphone.
import { existsSync } from 'node:fs';
import { expect, phone, test } from './app.ts';

const wav = `${process.cwd()}/tests/audio/slips.wav`;
test.skip(!existsSync(wav), 'no recordings in tests/audio');
test.use({
	...phone,
	launchOptions: {
		args: [
			'--use-fake-ui-for-media-stream',
			'--use-fake-device-for-media-stream',
			`--use-file-for-fake-audio-capture=${wav}%noloop`,
		],
	},
});
test('listening through a microphone', async ({ app, page }) => {
	await app.open({ theme: 'dark', lang: 'en' });
	await app.choose('review');
	await page.click('#bar [data-s="1"]');
	await app.wait(150);
	await page.click('[data-ear]');
	await page.waitForSelector('[data-ear=on]', { timeout: 20_000 });
	await expect
		.poll(() => app.count('.w[data-k="2:59"]:not(.hid):not(.end)'), { timeout: 15_000 })
		.toBeGreaterThan(3);
	expect(await page.locator('.w[data-k="2:59"][data-w="0"].check').count(), 'starting late is no slip').toBe(
		0,
	);
	await app.plus();
	expect(await app.count('.w[data-k="2:59"].hid'), '+ still works').toBe(0);
	await expect(page.locator('[data-ear=on]')).toHaveCount(1);
	await page.click('#bar [data-s="0"]');
	await expect(app.bar()).toBeHidden();
	await app.choose('review');
	await expect(page.locator('[data-ear]'), 'the microphone is off when it is opened again').toHaveAttribute(
		'data-ear',
		'',
	);
});
