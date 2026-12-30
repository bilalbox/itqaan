// What a Voice mode sitting asks and keeps: range-bounded following across pages, stretch completion only after the last take is judged,
// Prompt me counting as a miss, Back preserving existing slips, Ask me openings & non-overlapping questions, end list, and
// words counted afresh when starting.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Recitation, slipId } from '../../src/lib/recitation.ts';
import { Sitting } from '../../src/lib/sitting.ts';
import type { MushafIndex, PageData } from '../../src/lib/types.ts';
import { Weak } from '../../src/lib/weak.svelte.ts';
import type { Event } from '../../src/listen/listener.ts';

const idx: MushafIndex = JSON.parse(readFileSync('public/data/index.json', 'utf8'));
const pages = new Map(
	[2, 9, 10, 11].map((p) => [p, JSON.parse(readFileSync(`public/data/p${p}.json`, 'utf8')) as PageData]),
);
const size = (k: string) => [...pages.values()].find((d) => d.v[k])!.v[k].w.length;
const words = (from: number, to: number): Event[] =>
	Array.from({ length: to - from }, (_, i) => ({ type: 'word', i: from + i }));

function setup() {
	const weak = new Weak();
	weak.clear();
	const begin = () => {
		const recitation = new Recitation(weak, size);
		return { recitation, sitting: new Sitting(async (p) => pages.get(p)!, recitation, idx) };
	};
	return { ...begin(), weak, begin };
}

test('the script stays strictly inside the chosen range across pages, never including neighbouring ayat', async () => {
	const { sitting } = setup();
	// Mid-page 9 (2:59..2:61) into page 10 (2:62) — excludes 2:58 and 2:63..2:69
	const aimed = (await sitting.aim(['2:59', '2:60', '2:61', '2:62']))!;
	const ks = [...new Set(aimed.text.words.map((w) => w.k))];
	expect(ks).toEqual(['2:59', '2:60', '2:61', '2:62']);
	expect(aimed.pos).toBe(0);
	expect(aimed.doneImmediately).toBe(false);
});

test('a multi-page range loads ahead incrementally and never goes past the chosen range', async () => {
	const { sitting } = setup();
	// Pages 9, 10, 11: 2:61 (p9), 2:62..2:69 (p10), 2:70 (p11)
	const stretch = ['2:61', '2:62', '2:63', '2:64', '2:65', '2:66', '2:67', '2:68', '2:69', '2:70'];
	const aimed = (await sitting.aim(stretch))!;
	expect([...new Set(aimed.text.words.map((w) => w.k))]).toEqual(stretch.slice(0, -1)); // p9 + p10 loaded first
	// Hearing a word on page 10 triggers loading page 11 (only 2:70, not 2:71+)
	const p10Start = size('2:61');
	const out = sitting.heard(words(p10Start, p10Start + 1));
	expect(out.needMore).toBe(true);
	const more = (await sitting.more())!;
	expect([...new Set(more.words.map((w) => w.k))]).toEqual(['2:70']);
	expect(await sitting.more()).toBeNull();
});

test('only a take that reached the last word of the stretch finishes it, and only once every page is read', async () => {
	const { sitting } = setup();
	const { text } = (await sitting.aim(['2:59', '2:60']))!;
	const total = text.words.length;
	sitting.heard(words(0, total)); // all of it is heard, but an earlier take is judged first
	expect(sitting.finishedBy(size('2:59'))).toBe(false);
	expect(sitting.finishedBy(total)).toBe(true);

	const long = ['2:61', '2:62', '2:63', '2:64', '2:65', '2:66', '2:67', '2:68', '2:69', '2:70'];
	const first = (await sitting.aim(long))!;
	expect(sitting.finishedBy(first.text.words.length), 'page 11 is still to come').toBe(false);
	const more = (await sitting.more())!;
	expect(sitting.finishedBy(first.text.words.length + more.words.length)).toBe(true);
});

test('goes on from a place far into the range, and Back reaches the pages before it', async () => {
	const { sitting } = setup();
	const all = [58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73].map((a) => `2:${a}`);
	const aimed = (await sitting.aim(all, { at: { k: '2:70', w: 3 } }))!;
	expect(aimed.text.words[0].k, 'from a page before').toBe('2:62');
	expect(sitting.place).toEqual({ k: '2:70', w: 3, ayahIndex: 12 });
	expect(aimed.pos).toBe(sitting.find('2:70', 3));
	expect(sitting.back()).toMatchObject({ k: '2:70', w: 0, pos: sitting.find('2:70', 0) });
	expect(sitting.back()).toMatchObject({ k: '2:69', w: 0 });

	await sitting.aim(all, { at: { k: '2:62', w: size('2:62') } });
	expect(sitting.place, 'an ayah just finished leads to the next').toEqual({ k: '2:63', w: 0, ayahIndex: 5 });
	await sitting.aim(all, { at: { k: '2:70', w: 0 } });
	for (let a = 69; a >= 62; a--) expect(sitting.back().k).toBe(`2:${a}`);
	expect(sitting.back(), 'its page has to be read again').toEqual({ k: '2:61', w: 0, pos: null });
});

test('going on with a question keeps to what follows its opening', async () => {
	const { sitting } = setup();
	const aimed = (await sitting.aim(['2:2', '2:3'], { ask: true, at: { k: '2:3', w: 1 } }))!;
	expect(aimed.pos).toBe(size('2:2') + 1);
	expect((await sitting.aim(['2:2', '2:3'], { ask: true, at: { k: '2:2', w: 0 } }))!.pos).toBe(4);
});

test('ayat not reached are left unquestioned when ending early', async () => {
	const { sitting } = setup();
	await sitting.aim(['2:58', '2:59', '2:60']);
	// Reader skipped word 2 of 2:58 and stopped after 2:58
	sitting.heard([...words(0, 2), ...words(3, size('2:58'))]);
	sitting.judged([{ type: 'skip', i: 2 }]);
	expect(sitting.openSlips().map((s) => slipId(s.slip))).toEqual(['2:58/2']);
	// 2:59 and 2:60 were never reached and produce no slips
	expect(sitting.openSlips().every((s) => s.slip.k === '2:58')).toBe(true);
});

test('Prompt me speaks the current word and next two (capped at end of ayah) and counts as a miss', async () => {
	const { sitting, weak } = setup();
	await sitting.aim(['2:59', '2:60']);
	const n = size('2:59');

	// At start of 2:59: words 0, 1, 2
	const p1 = sitting.prompt()!;
	expect([p1.k, p1.from, p1.to]).toEqual(['2:59', 0, 2]);
	expect(weak.marks['2:59/0']?.[0]).toBe(1);

	// Near end of 2:59 (only 2 words remaining): caps at n - 1
	sitting.heard(words(0, n - 2));
	const p2 = sitting.prompt()!;
	expect([p2.k, p2.from, p2.to]).toEqual(['2:59', n - 2, n - 1]);
	expect(weak.marks[`2:59/${n - 2}`]?.[0]).toBe(1);
});

test('Back returns to the start of the current ayah, or previous ayah if already at start, keeping existing slips', async () => {
	const { sitting } = setup();
	await sitting.aim(['2:58', '2:59', '2:60']);
	const n0 = size('2:58');

	// Recite 2:58 skipping word 3, then start 2:59 (2 words in)
	sitting.heard([...words(0, 3), ...words(4, n0)]);
	sitting.judged([{ type: 'skip', i: 3 }]);
	sitting.heard(words(n0, n0 + 2));
	expect(sitting.place).toEqual({ k: '2:59', w: 2, ayahIndex: 1 });

	// Mid-ayah 2:59 -> Back goes to start of 2:59
	expect(sitting.back().pos).toBe(n0);
	expect(sitting.place).toEqual({ k: '2:59', w: 0, ayahIndex: 1 });

	// Already at start of 2:59 -> Back goes to start of 2:58
	expect(sitting.back().pos).toBe(0);
	expect(sitting.place).toEqual({ k: '2:58', w: 0, ayahIndex: 0 });
	// Existing slip on 2:58 stays until a later take or takeBack
	expect(sitting.openSlips().map((s) => slipId(s.slip))).toEqual(['2:58/3']);

	// Already at start of stretch -> stays at 0
	expect(sitting.back().pos).toBe(0);
});

test('Ask me opening starts reader at the word after the opening, and finishes immediately if opening covers the whole question', async () => {
	const { sitting, weak } = setup();
	// 2:2 has waqf at index 3 ("رَيۡبَۛ"), length 7 -> opening is 0..3, reader continues from word 4
	const aimed = (await sitting.aim(['2:2', '2:3'], { ask: true }))!;
	expect(aimed.opening).toEqual({ k: '2:2', from: 0, to: 3 });
	expect(aimed.pos).toBe(4);
	expect(aimed.doneImmediately).toBe(false);
	expect(sitting.place).toEqual({ k: '2:2', w: 4, ayahIndex: 0 });

	// Opening words do not weaken weak words or become slips even if events appear before that
	weak.restore(new Map([['2:2/0', [2, 2, '2026-01-01']]]));
	sitting.heard(words(0, 5));
	expect(weak.marks['2:2/0']?.[0]).toBe(2);

	// 2:1 ("الم") has 1 word and no waqf -> a 1-ayah question on 2:1 finishes immediately after opening
	const short = (await sitting.aim(['2:1'], { ask: true }))!;
	expect(short.opening).toEqual({ k: '2:1', from: 0, to: 0 });
	expect(short.doneImmediately).toBe(true);
});

test('starting a new sitting lets words be missed or known afresh, and taking a slip back removes it from the end list', async () => {
	const { sitting: first, weak, begin } = setup();
	weak.restore(new Map([['2:58/0', [2, 2, '2026-01-01']]]));

	await first.aim(['2:58']);
	first.heard(words(0, 1)); // eases 2 -> 1 in sitting 1
	expect(weak.marks['2:58/0']?.[0]).toBe(1);
	first.heard(words(0, 1)); // already eased this sitting
	expect(weak.marks['2:58/0']?.[0]).toBe(1);

	// New sitting counts afresh -> can ease 1 -> removed
	const { sitting, recitation } = begin();
	await sitting.aim(['2:58']);
	sitting.heard(words(0, 1));
	expect(weak.marks['2:58/0']).toBeUndefined();

	// Slip shows on end list with Arabic text, and disappears when taken back
	sitting.judged([{ type: 'skip', i: 1 }]);
	const slips = sitting.openSlips();
	expect(slips).toHaveLength(1);
	expect(slips[0].text).toBe(pages.get(9)!.v['2:58'].w[1].t);
	recitation.takeBack(slips[0].slip);
	expect(sitting.openSlips()).toEqual([]);
});

test('a page with a prompt: a new attempt from its top, in which slips can be found, and an old one stays until it is said right', async () => {
	const { sitting, recitation } = setup();
	sitting.repeats = true;
	await sitting.aim(['2:60', '2:61', '2:62']);
	const end = size('2:60') + size('2:61');
	sitting.heard([...words(0, 3), ...words(4, 8)]);
	sitting.judged([{ type: 'skip', i: 3 }]);
	expect(sitting.willRepeat).toBe(false);
	sitting.prompt();
	sitting.heard(words(8, end + 2));
	expect(sitting.place, 'what is said of the next page does not count').toMatchObject({ k: '2:62', w: 0 });
	expect(recitation.isSaid('2:62', 0)).toBe(false);
	expect(sitting.prompt(), 'the page is over').toBeNull();
	expect([sitting.repeatsAfter(end - 1), sitting.repeatsAfter(end)]).toEqual([false, true]);
	expect(recitation.allRecalled()).toEqual([]);

	expect(sitting.repeat(), 'where the stretch begins on the page').toBe(0);
	const slips = () => sitting.openSlips().map((s) => slipId(s.slip));
	expect(slips()).toEqual(['2:60/3']);
	sitting.heard([...words(0, 5), ...words(6, end)]);
	sitting.judged([{ type: 'skip', i: 5 }]);
	expect(slips()).toEqual(['2:60/5']);
	expect(sitting.repeatsAfter(end)).toBe(false);
	expect(recitation.allRecalled()).toEqual(['2:60', '2:61']);
});

test('a prompt for the first word of a page is about that page, and going back before it by hand begins it anew', async () => {
	const { sitting } = setup();
	sitting.repeats = true;
	await sitting.aim(['2:60', '2:61', '2:62', '2:63']);
	const end = size('2:60') + size('2:61');
	sitting.heard(words(0, end));
	expect(sitting.prompt()).toMatchObject({ k: '2:62', from: 0 });
	expect(sitting.repeatsAfter(end), 'not the page before').toBe(false);
	sitting.heard(words(end, end + size('2:62') + 2));
	sitting.back();
	expect(sitting.willRepeat, 'to 2:63, which is not its top').toBe(true);
	sitting.back();
	expect([sitting.place.k, sitting.willRepeat]).toEqual(['2:62', false]);
	sitting.prompt();
	expect([sitting.back().k, sitting.willRepeat]).toEqual(['2:61', false]);
});

test('a stretch is not over while an ayah of it was passed over, and is once that is said', async () => {
	const { sitting } = setup();
	await sitting.aim(['2:58', '2:59', '2:60']);
	const [a, b, c] = ['2:58', '2:59', '2:60'].map(size);
	sitting.heard([...words(0, a), ...words(a + b, a + b + c)]);
	const out = sitting.judged([{ type: 'skip', i: a, n: b }]);
	expect(out.asked).toMatchObject([{ k: '2:59', about: 'passed' }]);
	expect(sitting.finishedBy(a + b + c)).toBe(false);
	expect(sitting.sendBack()).toEqual({ at: a, from: a });
	expect(sitting.place).toEqual({ k: '2:59', w: 0, ayahIndex: 1 });
	// the qari says how it begins, and they go on after him
	expect(sitting.sendBack({ k: '2:59', from: 0, to: 2 })).toEqual({ at: a, from: a + 3 });
	sitting.heard(words(a + 3, a + b));
	expect(sitting.finishedBy(a + b - 1), 'an earlier take').toBe(false);
	expect(sitting.finishedBy(a + b)).toBe(true);
	expect(sitting.openSlips().map((s) => slipId(s.slip))).toEqual(['2:59/0']);
});

test('after Back, a word left out the second time is noticed', async () => {
	const { sitting } = setup();
	await sitting.aim(['2:59', '2:60']);
	sitting.heard(words(0, 6));
	sitting.back();
	sitting.heard([...words(0, 2), ...words(3, 6)]);
	expect(sitting.judged([{ type: 'skip', i: 2 }]).asked).toMatchObject([
		{ k: '2:59', from: 2, about: 'skip' },
	]);
});
