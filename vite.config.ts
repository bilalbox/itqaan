import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { CACHE } from './src/lib/caches.ts';

const at = (file: string) => fileURLToPath(new URL(file, import.meta.url));

/** the day it was built and the commit; +: with changes not committed */
function version() {
	const day = new Date().toISOString().slice(0, 10);
	try {
		const git = (args: string) => execSync(`git ${args}`, { encoding: 'utf8' }).trim();
		return `${day} (${git('rev-parse --short HEAD')}${git('status --porcelain') ? '+' : ''})`;
	} catch {
		return day; // not in a clone
	}
}

export default defineConfig({
	define: { __SITE__: JSON.stringify(version()) },
	plugins: [
		svelte(),
		cloudflare(), // `cf deploy` builds through this, as cloudflare.config.ts says
		VitePWA({
			includeManifestIcons: false,
			injectRegister: false, // src/lib/offline.svelte.ts does it
			registerType: 'prompt', // a new version waits to be asked for (src/lib/update.svelte.ts): a reload would cut a recitation short
			manifest: {
				id: '/',
				name: 'إتقان',
				short_name: 'إتقان',
				description: 'مصحف هادئ لإتقان الحفظ',
				lang: 'ar',
				dir: 'rtl',
				start_url: '/',
				display: 'standalone',
				theme_color: '#fffdf6',
				background_color: '#fffdf6',
				icons: [
					{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
					{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
					{ src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
				],
			},
			workbox: {
				clientsClaim: true,
				cleanupOutdatedCaches: true,
				globPatterns: [
					'*.html',
					'privacy/*.html',
					'assets/*',
					'icons/*',
					'listen/*.js',
					'data/{index,text}.json',
					'fonts/{hafs,naskh,literata}.woff2',
				],
				navigateFallbackDenylist: [/^\/privacy/],
				runtimeCaching: [
					{
						// the text may be corrected in a later version: show the saved page, and fetch the new one for next time
						urlPattern: ({ url, sameOrigin }) =>
							sameOrigin && /\/data\/(\w+\/)?(p\d+|surahs)\.json$/.test(url.pathname),
						handler: 'StaleWhileRevalidate',
						options: { cacheName: CACHE.data },
					},
					{
						urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/fonts\/[pt]\d+\.woff2$/.test(url.pathname),
						handler: 'CacheFirst',
						options: { cacheName: CACHE.fonts },
					},
					{
						// Quran Lab's loader, so that listening can also start without a connection
						urlPattern: ({ url }) => /^https:\/\/web2?\.quranlab\.ai\/4\/loader\.js$/.test(url.href),
						handler: 'StaleWhileRevalidate',
						options: { cacheName: CACHE.listen },
					},
				],
			},
		}),
	],
	server: { port: 4180, strictPort: true },
	preview: { port: 4181, strictPort: true },
	worker: { format: 'es' },
	build: {
		target: 'es2022',
		rollupOptions: { input: [at('index.html'), at('privacy/index.html')] },
	},
	// VITE_SURAHS: the same whatever the shell has, or the tests would depend on where they are run
	test: { include: ['tests/unit/**/*.test.ts'], env: { VITE_SURAHS: 'https://suras.test' } },
});
