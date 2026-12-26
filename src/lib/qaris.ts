import type { AyahKey } from './types.ts';

export type Qari = 'akhdar' | 'husary';
/** Whose recordings can be played: fetched ayah by ayah from EveryAyah, never kept on our own server. */
export const QARIS: readonly { id: Qari; at: string; mb: number }[] = [
	{ id: 'akhdar', at: 'Ibrahim_Akhdar_32kbps', mb: 460 },
	{ id: 'husary', at: 'Husary_64kbps', mb: 1230 },
];
export const fileOf = (qari: Qari, k: AyahKey) => {
	const [s, a] = k.split(':');
	return `https://everyayah.com/data/${QARIS.find((x) => x.id === qari)!.at}/${s.padStart(3, '0')}${a.padStart(3, '0')}.mp3`;
};
export const BASMALA: AyahKey = '1:1';
/** said before the first ayah of a sura, except where it is that ayah, and before al-Tawba */
export const opens = (k: AyahKey) => k.endsWith(':1') && k !== '1:1' && k !== '9:1';

/** The word being said at a time, from when each begins and ends; -1 before the first. */
export function wordAt(times: number[], at: number): number {
	let i = -1;
	while (2 * (i + 1) < times.length && times[2 * (i + 1)] <= at) i++;
	return i;
}
