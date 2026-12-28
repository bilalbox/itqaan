import { onTestFinished, vi } from 'vitest';

/** The storage of the browser, empty, for one test. */
export function onDevice() {
	const kept = new Map<string, string>();
	const storage = {
		getItem: (k: string) => kept.get(k) ?? null,
		setItem: (k: string, v: string) => void kept.set(k, v),
		clear: () => kept.clear(),
	};
	vi.stubGlobal('localStorage', storage);
	onTestFinished(() => void vi.unstubAllGlobals());
	return storage;
}
