// Listening to recordings of 2:59 onwards. They are not ours to publish, so without tests/audio these are skipped.
import { existsSync } from 'node:fs';
import { expect, phone, test } from './app.ts';

const wav = (name: string) => `tests/audio/${name}.wav`;
test.skip(!existsSync(wav('slips')), 'no recordings in tests/audio');
test.use({ ...phone, launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } });

test('slips are marked, and only those', async ({ app, page }) => {
	await app.microphone(wav('slips'));
	await app.open();
	await app.choose('review');
	await app.plus();
	await app.listen();
	await app.wait(5000);
	const said = await app.count('.w[data-k="2:59"]:not(.hid):not(.end)');
	expect(said, 'words appear as they are recited').toBeGreaterThan(1);
	expect(said).toBeLessThan(17);
	await page.waitForFunction(
		() => document.querySelectorAll('.w[data-k="2:60"]:not(.hid):not(.end)').length > 12,
		null,
		{ timeout: 40_000 },
	);
	expect(await app.flags()).toEqual(['2:59/2', '2:60/8']);
	const marks = await app.marks();
	expect([marks['2:59/2'][0], marks['2:60/8'][0]]).toEqual([1, 1]);
	await app.word('2:60', 8).click();
	await expect(app.chooser(), 'it says what it heard').toContainText('بَجَ');
	await page.click('[data-r=fine]');
	await app.wait(300);
	expect(await app.flags(), 'taken back').toEqual(['2:59/2']);
	expect((await app.marks())['2:60/8']).toBeUndefined();
	await page.click('[data-ear]');
	await app.wait(200);
	const mic = await page.evaluate(() => {
		const w = window as unknown as { tracks: MediaStreamTrack[]; asked: { audio: MediaTrackConstraints } };
		return [w.tracks.every((x) => x.readyState === 'ended'), w.asked.audio.noiseSuppression];
	});
	expect(mic, 'the microphone is let go, and gave plain sound').toEqual([true, false]);
});

test('follows on to the next page', async ({ app, page }) => {
	await app.microphone(wav('turn'));
	await app.open();
	await app.choose('review');
	for (let i = 0; i < 3; i++) await app.plus();
	await app.listen();
	await page.waitForFunction(
		() => document.querySelectorAll('.w[data-k="2:62"]:not(.hid):not(.end)').length > 3,
		null,
		{ timeout: 50_000 },
	);
	await app.wait(600);
	expect(await app.pageNumber()).toBe(10);
	expect(await app.flags()).toEqual([]);
});

test('no microphone: it says so and the review goes on', async ({ app, page }) => {
	await page.addInitScript(() => {
		MediaDevices.prototype.getUserMedia = async () => {
			throw new DOMException('no', 'NotAllowedError');
		};
	});
	await app.open();
	await app.choose('review');
	await page.click('[data-ear]');
	await expect(app.tip()).toContainText('غير متاح');
	await expect(page.locator('[data-ear]')).toHaveAttribute('data-ear', '');
	await app.plus();
	expect(await app.count('.w[data-k="2:58"].hid')).toBe(0);
});

test('stopping early, and when the mode changes', async ({ app, page }) => {
	await app.microphone(wav('slips'));
	await app.open();
	await app.choose('review');
	await page.click('[data-ear]');
	await app.wait(30);
	await page.click('[data-ear]');
	await app.wait(2500);
	await expect(page.locator('[data-ear]')).toHaveAttribute('data-ear', '');
	await app.listen();
	await app.choose('test');
	await expect(app.bar()).toBeHidden();
	expect(await page.locator('.w.mask').count()).toBeGreaterThan(0);
	await app.choose('review');
	await expect(page.locator('[data-ear]')).toHaveAttribute('data-ear', '');
});
