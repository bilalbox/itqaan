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
/** files on their way here at this moment */
const coming = new Map<string, Promise<unknown>>();
/** Lets a file be asked for by one at a time: whoever else wants it waits, and then finds it kept, or asks for it themselves. */
async function inTurn<T>(file: string, ask: () => Promise<T>): Promise<T> {
	while (coming.has(file)) await coming.get(file)!.catch(() => {});
	const asking = ask();
	coming.set(file, asking);
	try {
		return await asking;
	} finally {
		coming.delete(file);
	}
}
/** Has a file kept in a cache, unless it is there. Fails if there is no room. */
export function keep(name: string, file: string, signal?: AbortSignal): Promise<void> {
	return inTurn(file, async () => {
		const cache = await caches.open(name);
		if (!(await cache.match(file))) await cache.put(file, await got(file, signal));
	});
}
/** how many files are asked for at once: not more until a phone and a whole mushaf have been timed */
const AT_ONCE = 6;
/**
 * Has files kept, each once and several at a time, in the order given; kept: told of each. No further file is begun once one has
 * failed, or the signal is given: it then fails too.
 */
export async function keepAll(
	files: [cache: string, file: string][],
	signal: AbortSignal,
	kept: (file: string) => void = () => {},
): Promise<void> {
	const left = new Map(files.map(([cache, file]) => [file, cache])).entries();
	let failed = false;
	const get = async () => {
		for (const [file, cache] of left) {
			if (failed) return;
			signal.throwIfAborted();
			try {
				await keep(cache, file, signal);
			} catch (e) {
				failed = true;
				throw e;
			}
			if (!failed && !signal.aborted) kept(file);
		}
	};
	await Promise.all(Array.from({ length: AT_ONCE }, get));
}
/** A file from a cache, or else fetched and kept there. If it cannot be kept it is given all the same. */
export function through(name: string, file: string): Promise<Response> {
	return inTurn(file, async () => {
		const cache = 'caches' in globalThis ? await caches.open(name).catch(() => null) : null;
		const had = await cache?.match(file);
		if (had) return had;
		const r = await got(file);
		await cache?.put(file, r.clone()).catch(() => {});
		return r;
	});
}
