import { defineConfig } from '@playwright/test';

// The app as it is built, except for listening (listen.test.ts), which needs the development key that only the dev server reads.
export default defineConfig({
	testDir: 'tests/e2e',
	fullyParallel: true,
	workers: 6,
	reporter: 'list',
	timeout: 60_000,
	expect: { timeout: 6_000, toHaveScreenshot: { maxDiffPixels: 0, threshold: 0.03, animations: 'disabled' } },
	snapshotPathTemplate: 'tests/e2e/reference/{arg}-{projectName}{ext}',
	use: { baseURL: process.env.ITQAAN_URL ?? 'http://localhost:4181', actionTimeout: 6_000 },
	projects: [
		{
			name: 'chromium',
			use: {
				browserName: 'chromium',
				launchOptions: { args: ['--font-render-hinting=none', '--disable-lcd-text'] },
			},
		},
		{ name: 'firefox', use: { browserName: 'firefox' }, grep: /@every/ },
		{ name: 'webkit', use: { browserName: 'webkit' }, grep: /@every/ },
	],
	// 127.0.0.1: where localhost is ::1 to Vite, it is not to all who ask for it here
	webServer: [
		{
			command: 'pnpm exec vite build --mode test && pnpm exec vite preview --host 127.0.0.1',
			url: 'http://localhost:4181',
			reuseExistingServer: true,
			timeout: 120_000,
		},
		{ command: 'pnpm exec vite --host 127.0.0.1', url: 'http://localhost:4180', reuseExistingServer: true },
	],
});
