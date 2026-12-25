/** Where the service worker keeps what it has fetched; vite.config.ts and the download in the settings share the names. */
export const CACHE = { data: 'itqaan-data', fonts: 'itqaan-fonts', listen: 'itqaan-loader' } as const;
/** no longer written: the earlier model and its runtime, some 30 MB */
export const OLD_CACHES = ['itqaan-listen'];
