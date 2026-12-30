import { expect, phone, test } from './app.ts';

test.use(phone);
const mark = (
	app: { word(k: string, i: number): import('@playwright/test').Locator },
	k: string,
	i: number,
) => app.word(k, i).getAttribute('data-weak');

test('a peek marks the word, and it is kept @every', async ({ app, page }) => {
	await app.open();
	await app.choose('review');
	await app.word('2:58', 5).click();
	await app.wait(300);
	expect(await app.inked(app.word('2:58', 5))).toBe(true);
	await expect(app.tip(), 'the first mark is explained').toContainText('مظلّلة');
	const first = await app.marks();
	expect(Object.keys(first)).toEqual(['2:58/5']);
	expect(first['2:58/5'].slice(0, 2)).toEqual([1, 1]);
	await app.word('2:58', 5).click();
	await app.wait(300);
	expect((await app.marks())['2:58/5'][1], 'the same attempt counts once').toBe(1);
	await app.plus();
	expect(await mark(app, '2:58', 5), 'the mark survives the reveal').toBe('1');
	await app.minus();
	await app.word('2:58', 5).click();
	await app.wait(300);
	expect((await app.marks())['2:58/5'][0], 'the next attempt strengthens it').toBe(2);
	await page.reload();
	await app.ready();
	expect(await mark(app, '2:58', 5)).toBe('2');
});

test('marks fade when the ayah is recited, not when it is rushed', async ({ app, page }) => {
	await app.open(
		{},
		{
			'2:58/5': [2, 4, '2026-12-20'],
			'2:59/2': [1, 1, '2026-12-20'],
			'2:60/8': [3, 5, '2026-12-24'],
			bad: 7,
		},
	);
	expect(await page.locator('[data-weak]').count(), 'a broken entry is ignored').toBe(3);
	await app.choose('review');
	await app.plus();
	expect((await app.marks())['2:58/5'][0]).toBe(2);
	await app.wait(4600);
	await app.plus();
	expect((await app.marks())['2:59/2']).toBeUndefined();
	await app.word('2:60', 3).click();
	await app.wait(9800);
	await app.plus();
	const m = await app.marks();
	expect(m['2:60/8'][0], 'a clean word eases').toBe(2);
	expect(m['2:60/3'][0], 'a peeked one does not').toBe(1);
});

test('in the notes, the test and the settings', async ({ app, page }) => {
	await app.open({ tajwid: true }, { '2:58/5': [3, 4, '2026-12-20'] });
	await app.hold('2:58', 5);
	await expect(page.locator('.missed')).toContainText('٤ مرات');
	await page.click('[data-unmark]');
	await app.wait(300);
	expect((await app.marks())['2:58/5']).toBeUndefined();
	expect(await mark(app, '2:58', 5)).toBeNull();
	await app.escape();

	await app.choose('test');
	await page.locator('.w.mask[data-k="2:60"]').first().click();
	await page.locator('.opt', { hasText: 'بَجَ' }).click();
	await app.wait(400);
	expect((await app.marks())['2:60/8'][0], 'a wrong answer marks').toBe(1);
	await expect(page.locator('.opt.yes')).toHaveCount(1);
	await expect(page.locator('.opt.no')).toHaveCount(1);
	await page.click('.opt.why');
	await app.wait(500);
	expect(await app.tab(), 'from the answer to its rule').toBe('similar');
	await app.escape();
	await app.choose('test');
	await app.choose('settings');
	await page.click('[data-clear]');
	expect(Object.keys(await app.marks()), 'the first tap only asks').toHaveLength(1);
	await page.click('[data-clear]');
	await app.wait(200);
	expect(Object.keys(await app.marks())).toHaveLength(0);
	expect(await page.locator('[data-weak]').count()).toBe(0);
});

test('a right answer in the test is kept and the menu goes away', async ({ app, page }) => {
	await app.open({}, { '2:60/8': [2, 2, '2026-12-20'] });
	await app.choose('test');
	await page.locator('.w.mask[data-k="2:60"]').first().click();
	await page.locator('.opt', { hasText: 'فَٱنفَجَ' }).click();
	await expect(page.locator('.w.kept')).not.toHaveCount(0);
	await expect(app.chooser()).toHaveCount(0);
	expect((await app.marks())['2:60/8'][0]).toBe(1);
});

for (const [how, wording, look] of [
	['right', 'فَٱنفَجَ', 'kept'],
	['wrong', 'بَجَ', 'wrong'],
])
	test(`a ${how} answer can be seen again while the test lasts`, async ({ app, page }) => {
		await app.open();
		await app.choose('test');
		await page.locator('.w.mask[data-k="2:60"]').first().click();
		await page.locator('.opt', { hasText: wording }).click();
		const word = page.locator(`.w.${look}[data-k="2:60"]`).first();
		await expect(word, 'green or red').toHaveCSS(
			'color',
			look === 'kept' ? 'rgb(10, 106, 92)' : 'rgb(176, 40, 28)',
		);
		if (look === 'wrong') await word.click(); // the wordings are still in view
		await expect(app.chooser()).toHaveCount(0);
		await word.click();
		await expect(page.locator('.opt.yes')).toHaveCount(1);
		await expect(page.locator('.opt.no')).toHaveCount(look === 'wrong' ? 1 : 0);
		const wordings = await page.locator('.opt:not(.why)').count();
		await expect(page.locator('.opt small'), 'each wording with its verse').toHaveCount(wordings);
		await page.screenshot({ path: `test-results/look-alike-${how}.png` });
		const marks = await app.marks();
		await page.locator('.opt.yes').click();
		await expect(app.chooser(), 'it stays until it is put away').toHaveCount(1);
		expect(await app.marks(), 'and is not answered twice').toEqual(marks);
		await app.escape();
		await app.choose('test');
		await app.choose('test');
		await expect(page.locator('.w.kept, .w.wrong'), 'a new test begins afresh').toHaveCount(0);
	});

test('the notes shrink to what is left after unmarking', async ({ app, page }) => {
	await app.open({}, { '2:58/5': [3, 4, '2026-12-20'] });
	await app.hold('2:58', 5);
	const before = (await app.top())!;
	await page.click('[data-unmark]');
	await app.wait(700);
	expect(await app.top()).toBeGreaterThan(before + 20);
});

test('marks made in two tabs are all kept', async ({ app, page, context }) => {
	await app.open();
	const other = await context.newPage();
	await other.goto('/');
	await other.waitForSelector('.w[data-k="2:58"]');
	const mark = { '2:58/2': [2, 2, '2026-01-01'] };
	await other.evaluate((m) => localStorage.setItem('itqaan-weak-words', JSON.stringify(m)), mark);
	await page.bringToFront();
	await expect(app.word('2:58', 2), 'shown here at once').toHaveAttribute('data-weak', '2');
	await app.choose('review');
	await app.word('2:58', 4).click();
	await expect.poll(async () => Object.keys(await app.marks()).sort()).toEqual(['2:58/2', '2:58/4']);
});
