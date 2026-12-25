// SPDX-License-Identifier: LicenseRef-NPL-1.3 (LICENSES/NPL-1.3.txt): it follows Quran Lab's documentation.
// Judges takes off the page's main thread.
import type { Calibration } from './feedback.ts';
import { judge, type Slip } from './judge.ts';
import type { Take } from './listener.ts';

/** first the loaded model's own calibration, as text, and the context; then takes */
export type JudgeRequest = { calibration: string; context: string } | { id: number; take: Take };
export type JudgeAnswer = { id: number; slips: Slip[] } | { id: number; error: string };

const page = self as unknown as { postMessage(m: JudgeAnswer): void };
let model: { calibration: Calibration; context: string };
self.onmessage = ({ data: m }: MessageEvent<JudgeRequest>) => {
	if ('calibration' in m) {
		model = { calibration: JSON.parse(m.calibration), context: m.context };
		return;
	}
	try {
		page.postMessage({ id: m.id, slips: judge({ ...m.take, ...model }) });
	} catch (e) {
		page.postMessage({ id: m.id, error: String((e as Error)?.message ?? e) });
	}
};
