// Which itqaan this is, for whoever tries it and reports something.
import { appVersion } from './pocket.ts';
import { prefs } from './prefs.svelte.ts';

declare const __SITE__: string;

export const versions = () => [`itqaan ${__SITE__}`, ...(appVersion() ? [`Android ${appVersion()}`] : [])];

/** Copies what a report needs: no recitation, and nothing about the words missed. */
export async function copyDetails(): Promise<boolean> {
	const text = [
		...versions(),
		navigator.userAgent,
		`${innerWidth}x${innerHeight} @${devicePixelRatio}`,
		`lang ${prefs.lang}, sounds ${prefs.cues}, reciter ${prefs.qari}, page ${prefs.page}`,
		new Date().toISOString(),
	].join('\n');
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch (e) {
		console.warn('copy:', e);
		return false;
	}
}
