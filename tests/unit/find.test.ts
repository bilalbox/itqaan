import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { buildText, type Found, places, search } from '../../src/lib/find.ts';

const read = (name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8'));
const index = read('index');
const text = buildText(read('text'));
const said = (x: Found) =>
	x.kind === 'page'
		? `p${x.p}`
		: x.kind === 'juz' || x.kind === 'hizb'
			? `${x.kind} ${x.n}`
			: x.kind === 'sura'
				? `sura ${x.s}`
				: x.k;

test.each([
	['2:255', '2:255'],
	['٢:٢٥٥', '2:255'],
	['2 255', '2:255'],
	['البقرة 255', '2:255'],
	['سورة البقرة ٢٥٥', '2:255'],
	['Baqarah 286', '2:286'],
	['baqara', 'sura 2'],
	['ال عمران', 'sura 3'],
	['imran', 'sura 3'],
	['an-Nisa', 'sura 4'],
	['annisa', 'sura 4'],
	['المؤمنون', 'sura 23'],
	['muminun', 'sura 23'],
	['yaseen', 'sura 36'],
	['ash-Shams', 'sura 91'],
	['surat al-kahf', 'sura 18'],
	['asy-Syams', 'sura 91'],
	['adz-Dzariyat', 'sura 51'],
	['adzdzariyat', 'sura 51'],
	['al-Kautsar', 'sura 108'],
	['halaman 604', 'p604'],
	['ق', 'sura 50'],
	['juz 30', 'juz 30'],
	['الجزء ٥', 'juz 5'],
	['hizb 9', 'hizb 9'],
	['Ḥizb 60', 'hizb 60'],
	['حزب ٩', 'hizb 9'],
	['الحزب 12', 'hizb 12'],
	['صفحة ٥٠', 'p50'],
	['page 604', 'p604'],
])('%s is %s', (typed, want) => {
	expect(places(index, typed).map(said)[0]).toBe(want);
});

test('a number may be a page, a sura, a juzʾ or a ḥizb', () => {
	expect(places(index, '30').map(said)).toEqual(['p30', 'sura 30', 'juz 30', 'hizb 30']);
	expect(places(index, '604').map(said)).toEqual(['p604']);
});
test('what is not in the mushaf is not found', () => {
	for (const typed of ['2:287', '115:1', '0', '605', 'hizb 61', 'xyz', 'كلام ليس فيه'])
		expect([...places(index, typed), ...search(index, text, typed)], typed).toEqual([]);
});

// typed as people type today: without vowels, and often without hamzas
test.each([
	['الله لا اله الا هو الحي القيوم', '2:255', 0, 7],
	['ذلك الكتاب لا ريب', '2:2', 0, 4],
	['الصلاة الوسطى', '2:238', 3, 2],
	['والليل إذا يغشى', '92:1', 0, 3],
	['يا أيها المزمل', '73:1', 0, 2],
	['ايها المزمل', '73:1', 0, 2],
	['لقد جئتم شيئا إدا', '19:89', 0, 4],
	['فلما رأى القمر', '6:77', 0, 3],
	['يحيي ويميت', '2:258', null, null],
	['وآتينا داوود زبورا', '4:163', null, 3],
	['والسماوات مطويات', '39:67', null, 2],
	['بسم الله الرحمن الرحيم', '1:1', 0, 4],
	['وَالْعَصْرِ', '103:1', 0, 1],
])('%s is found in %s', (typed, k, i, n) => {
	const all = search(index, text, typed);
	const hit = all.find((x) => x.kind === 'words' && x.k === k);
	expect(hit, all.slice(0, 5).map(said).join()).toBeDefined();
	if (i !== null) expect(hit).toMatchObject({ i });
	if (n !== null) expect(hit).toMatchObject({ n });
});

test('whole words come before words that only begin so', () => {
	expect(search(index, text, 'والليل إذا يغشى').map(said)).toEqual(['92:1', '91:4']);
});
