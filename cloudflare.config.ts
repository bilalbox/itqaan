import type { CloudflareConfig } from 'cf/config';

// Static hosting only: itqaan runs entirely in the browser. A missing page or font is a real 404, never the app's own page.
export default {
	worker: {
		name: 'itqaan',
		compatibilityDate: '2026-12-01',
		domains: ['itqaan.23p.dev'],
		assets: { notFoundHandling: 'none' },
	},
} satisfies CloudflareConfig;
