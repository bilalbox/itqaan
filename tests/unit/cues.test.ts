import { expect, test } from 'vitest';
import { CUES, length } from '../../src/lib/cues.ts';

test('every cue is over within half a second or so', () => {
	expect(CUES.filter((c) => length(c) > 0.55)).toEqual([]);
});
