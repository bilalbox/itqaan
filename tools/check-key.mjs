// Before a deploy: the build must have been given the production Quran Lab key, or the site goes out without its vowel check
// (or with the development key, which only works on localhost). Says nothing of the key itself.
import { loadEnv } from 'vite';

const at = (mode) => process.env.VITE_QURANLAB_KEY ?? loadEnv(mode, process.cwd()).VITE_QURANLAB_KEY ?? '';
if (!/^qlk_v1_[\w-]+$/.test(at('production'))) {
	console.error('No production Quran Lab key: put VITE_QURANLAB_KEY in .env.production.local (see README.md).');
	process.exit(1);
}
if (!process.env.VITE_QURANLAB_KEY && at('production') === at('development')) {
	console.error('.env.production.local has the development key in it.');
	process.exit(1);
}
