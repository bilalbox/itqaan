// Takes handed to the judge while another is being judged: each gets its own answer.
import { expect, test, vi } from 'vitest';
import type { Take } from '../../src/listen/listener.ts';

let working = 0;
let most = 0;
vi.stubGlobal(
	'Worker',
	class {
		onmessage: ((e: { data: unknown }) => void) | null = null;
		terminate() {}
		postMessage(m: { id?: number }) {
			if (m.id === undefined) return;
			most = Math.max(most, ++working);
			setTimeout(() => {
				working--;
				this.onmessage?.({
					data: m.id === 2 ? { id: m.id, error: 'no' } : { id: m.id, slips: [{ i: m.id }] },
				});
			}, 5);
		}
	},
);
vi.stubGlobal('QuranLab', {
	TajweedClient: {
		create: async () => ({
			prefetch: async () => {},
			model: async () => ({
				calibration: { text: '{}' },
				reference: { fetch: async () => {} },
				defaultContext: '',
			}),
		}),
	},
});

test('takes are judged one after another, and one that fails holds up none', async () => {
	const { judgeTake, openModel } = await import('../../src/listen/model.svelte.ts');
	await openModel(() => {});
	const answers = await Promise.allSettled([1, 2, 3].map(() => judgeTake({} as Take)));
	expect(answers.map((x) => (x.status === 'fulfilled' ? x.value : x.reason.message))).toEqual([
		[{ i: 1 }],
		'no',
		[{ i: 3 }],
	]);
	expect(most).toBe(1);
});
