// SPDX-License-Identifier: LicenseRef-NPL-1.3 (LICENSES/NPL-1.3.txt): it follows Quran Lab's documentation.
// runs the vowel check off the page's main thread
import { check, type Heads, type ReferenceWord, reading } from './feedback.ts';

export interface CheckRequest {
	id: number;
	heads: Heads;
	ref: ReferenceWord[];
	/** the ayah's units when it is read without a stop */
	plain: { units: number[]; words: number[] };
	stops: number[];
	/** the loaded model's own, as text */
	calibration: string;
	context: string;
}
export type CheckAnswer =
	| { id: number; error: string }
	| { id: number; sites: { word: number; was: number[]; heard: number[]; cls: string }[] };

const page = self as unknown as { postMessage(m: CheckAnswer): void };
self.onmessage = ({ data: m }: MessageEvent<CheckRequest>) => {
	try {
		const x = m.stops.length ? reading(m.heads.log_probs, m.ref, m.stops) : m.plain;
		const r = check({
			heads: m.heads,
			calibration: JSON.parse(m.calibration),
			context: m.context,
			units: x.units,
			words: x.words,
		});
		page.postMessage({
			id: m.id,
			sites: r.sites.flatMap((s) =>
				s.flag ? [{ word: s.word, was: s.window, heard: s.flag.alternative, cls: s.flag.cls }] : [],
			),
		});
	} catch (e) {
		page.postMessage({ id: m.id, error: String((e as Error)?.message ?? e) });
	}
};
