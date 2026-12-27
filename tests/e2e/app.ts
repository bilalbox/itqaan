import { readFileSync } from 'node:fs';
import { type BrowserContextOptions, test as base, expect, type Locator, type Page } from '@playwright/test';

export { expect };
/** where the recordings of the qaris come from */
export const EVERY = /^https:\/\/(www\.)?everyayah\.com\//;
export const phone: BrowserContextOptions = {
	viewport: { width: 390, height: 844 },
	deviceScaleFactor: 2,
	hasTouch: true,
};
export const desk: BrowserContextOptions = { viewport: { width: 1440, height: 860 } };

export type Stored = Record<string, unknown>;
type Marks = Record<string, [number, number, string]>;

/** The app opened on page 9 (2:58 to 2:61), and what a reader does with it. */
export class App {
	constructor(readonly page: Page) {}

	/** prefs are only what is saved before the first visit: later changes survive a reload */
	async open(prefs: Stored = {}, marks?: Record<string, unknown>, first?: string) {
		await this.page.addInitScript(
			([p, m]) => {
				localStorage.itqaan ??= JSON.stringify(p);
				if (m) localStorage['itqaan-weak-words'] ??= JSON.stringify(m);
			},
			[{ page: 9, held: true, ...prefs }, marks] as const,
		);
		await this.page.goto('/');
		await this.ready(first);
	}
	/** first: an ayah to wait for, on the page it opens on */
	async ready(first = '2:58') {
		await this.page.waitForSelector(`.w[data-k="${first}"]`, { timeout: 20_000 });
		await this.page.waitForTimeout(450);
	}
	wait = (ms: number) => this.page.waitForTimeout(ms);
	word = (k: string, i: number) => this.page.locator(`.w[data-k="${k}"][data-w="${i}"]`).first();
	count = (s: string, p = 9) => this.page.locator(`.page[data-p="${p}"] ${s}`).count();
	inked = (w: Locator) => w.evaluate((e) => getComputedStyle(e.querySelector('i')!).opacity === '1');
	surface = () => this.page.locator('#surface');
	chooser = () => this.page.locator('#chooser');
	strip = () => this.page.locator('#strip');
	bar = () => this.page.locator('#bar');
	tip = () => this.page.locator('#tip');

	async strike(w: Locator) {
		const r = (await w.boundingBox())!;
		return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
	}
	/** a long press with the mouse */
	async hold(k: string, i: number) {
		const { x, y } = await this.strike(this.word(k, i));
		await this.page.mouse.move(x, y);
		await this.page.mouse.down();
		await this.wait(420);
		await this.page.mouse.up();
		await this.wait(600);
	}
	/** raises the quiet strip and chooses from it */
	async choose(what: 'review' | 'test' | 'voice' | 'find' | 'settings') {
		const { width, height } = this.page.viewportSize()!;
		await this.page.mouse.click(width / 2, height - 22);
		await this.page.click(`#strip [data-a=${what}]`);
		await this.wait(450);
	}
	async plus() {
		await this.page.click('#bar [data-s="1"]');
		await this.wait(350);
	}
	async minus() {
		await this.page.click('#bar [data-s="-1"]');
		await this.wait(350);
	}
	async escape() {
		await this.page.keyboard.press('Escape');
		await this.wait(550);
	}
	marks = (): Promise<Marks> =>
		this.page.evaluate(() => JSON.parse(localStorage['itqaan-weak-words'] ?? '{}'));
	prefs = (): Promise<Stored> => this.page.evaluate(() => JSON.parse(localStorage.itqaan));
	tab = () => this.page.locator('#surface [role=tab][aria-selected=true]').getAttribute('data-f');
	top = () =>
		this.page.evaluate(() => {
			const s = document.getElementById('surface')!;
			return s.hidden ? null : Math.round(s.getBoundingClientRect().top);
		});
	/** the page at the right edge of the screen */
	pageNumber = () =>
		this.page.evaluate(() =>
			Number(
				[...document.querySelectorAll<HTMLElement>('.page')].find(
					(e) => Math.abs(e.getBoundingClientRect().right - innerWidth) < 4,
				)?.dataset.p,
			),
		);

	/** Plays a recording where the microphone would be: window.play() starts it. stop: silence put into it, both in seconds. hiss: as in a real room, never nothing but zeros. */
	async microphone(file: string, stop: { at: number; long: number; hiss?: boolean } = { at: 0, long: 0 }) {
		await this.page.addInitScript(
			([wav, { at, long, hiss }]) => {
				navigator.mediaDevices.getUserMedia = async (asked) => {
					const c = new AudioContext();
					const a = await c.decodeAudioData(Uint8Array.from(atob(wav), (x) => x.charCodeAt(0)).buffer);
					const to = c.createMediaStreamDestination();
					const from = c.createBufferSource();
					const cut = Math.round(at * a.sampleRate);
					const all = c.createBuffer(1, a.length + Math.round(long * a.sampleRate), a.sampleRate);
					all.copyToChannel(a.getChannelData(0).slice(0, cut), 0);
					all.copyToChannel(a.getChannelData(0).slice(cut), 0, cut + all.length - a.length);
					const x = all.getChannelData(0);
					if (hiss) for (let i = 0; i < x.length; i++) x[i] += (Math.random() - 0.5) * 1e-4;
					from.buffer = all;
					from.connect(to);
					Object.assign(window, { play: () => from.start(), tracks: to.stream.getTracks(), asked });
					return to.stream;
				};
			},
			[readFileSync(file).toString('base64'), stop] as const,
		);
	}
	/** Keeps the notes that are sounded, to be read with tones(). */
	async hearTones() {
		await this.page.addInitScript(() => {
			const tones: number[] = [];
			Object.assign(window, { tones });
			const start = AudioScheduledSourceNode.prototype.start;
			AudioScheduledSourceNode.prototype.start = function (...x) {
				if (this instanceof OscillatorNode) tones.push(Math.round(this.frequency.value));
				return start.apply(this, x);
			};
		});
	}
	tones = () => this.page.evaluate(() => (window as unknown as { tones: number[] }).tones.join(' '));
	async listen() {
		await this.page.click('[data-ear]');
		await this.page.waitForSelector('[data-ear=on]', { timeout: 25_000 });
		await this.wait(300);
		await this.page.evaluate(() => (window as unknown as { play(): void }).play());
	}
	flags = () =>
		this.page
			.locator('.w.check')
			.evaluateAll((e) => (e as HTMLElement[]).map((x) => `${x.dataset.k}/${x.dataset.w}`));
}

export const test = base.extend<{ app: App }>({
	app: async ({ page }, use) => {
		const errors: string[] = [];
		page.on('pageerror', (e) => errors.push(e.message));
		await use(new App(page));
		expect(errors, 'errors on the page').toEqual([]);
	},
});
