/** Where the service worker keeps what it has fetched; vite.config.ts and the download in the settings share the names. */
export const CACHE = { data: 'itqaan-data', fonts: 'itqaan-fonts', listen: 'itqaan-loader' } as const;
/** what a qari recited, for each of them */
export const recited = (qari: string) => `itqaan-qari-${qari}`;
/** no longer written: the earlier model and its runtime, some 30 MB */
export const OLD_CACHES = ['itqaan-listen'];

async function got(file: string, signal?: AbortSignal): Promise<Response> {
	const r = await fetch(file, { signal });
	if (!r.ok) throw Error(`${file}: ${r.status}`);
	return r;
}
/** Has a file kept in a cache, unless it is there. Fails if there is no room. */
export async function keep(name: string, file: string, signal?: AbortSignal): Promise<void> {
	const cache = await caches.open(name);
	if (!(await cache.match(file))) await cache.put(file, await got(file, signal));
}
/** A file from a cache, or else fetched and kept there. If it cannot be kept it is given all the same. */
export async function through(name: string, file: string): Promise<Response> {
	const cache = 'caches' in globalThis ? await caches.open(name).catch(() => null) : null;
	const had = await cache?.match(file);
	if (had) return had;
	const r = await got(file);
	await cache?.put(file, r.clone()).catch(() => {});
	return r;
}
