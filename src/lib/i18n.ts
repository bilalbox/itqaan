import { mushafIndex } from './data.ts';
import { prefs } from './prefs.svelte.ts';

export const arNum = (n: number) => n.toLocaleString('ar-EG', { useGrouping: false });

export const JUZ =
	'الأول,الثاني,الثالث,الرابع,الخامس,السادس,السابع,الثامن,التاسع,العاشر,الحادي عشر,الثاني عشر,الثالث عشر,الرابع عشر,الخامس عشر,السادس عشر,السابع عشر,الثامن عشر,التاسع عشر,العشرون,الحادي والعشرون,الثاني والعشرون,الثالث والعشرون,الرابع والعشرون,الخامس والعشرون,السادس والعشرون,السابع والعشرون,الثامن والعشرون,التاسع والعشرون,الثلاثون'.split(
		',',
	);

const ar = {
	find: 'بحث',
	findWhat: 'سورة أو صفحة أو كلمات من آية',
	page: (n: number) => `صفحة ${arNum(n)}`,
	juz: (n: number) => `الجزء ${JUZ[n - 1]}`,
	noFind: 'لم أجد شيئًا',
	noText: 'تعذّر تحميل نص البحث',
	firstOf: (n: number, all: number) => `هذه أول ${arNum(n)} من ${arNum(all)}. زِد كلمةً للتضييق.`,
	word: 'الكلمة',
	ayah: 'الآية',
	similar: 'المتشابه',
	root: 'الجذر',
	raghib: 'المفردات للراغب',
	meaning: 'المعنى',
	irab: 'الإعراب',
	full: 'إعراب الآية كاملة',
	rule: 'الضابط',
	why: 'التوجيه',
	others: 'مواضع أخرى في الآية',
	test: 'اختبار المتشابه',
	review: 'مراجعة',
	done: 'إنهاء',
	plus: 'اكشف الآية التالية',
	minus: 'أخفِ آخر آية',
	upTo: 'اكشف إلى هنا',
	from: 'أخفِ من هنا',
	listen: 'استمع إلى تلاوتي',
	listening: 'أوقف الاستماع',
	listenTip: 'اتلُ، وستظهر الكلمات كلما نطقتها. صوتك لا يغادر جهازك.',
	listenTipV: 'اتلُ، وستظهر الكلمات كلما نطقتها. صوتك لا يغادر جهازك إلا إن اخترت مشاركته.',
	vowels: 'تدقيق الحركات',
	vowelsHint:
		'ينبّهك إلى حركة تغيّرت، بعد كل آية، وقد يخطئ. يُحمَّل ٥٥ م.ب من Quran Lab، وتصلها أعداد استخدام مجهولة.',
	vowelsGet: (n: number) => `يُحمَّل… ${arNum(n)}٪`,
	vowelsSlow: 'متوقف الآن: هذا الجهاز لا يلحق بتلاوتك. وبقية الاستماع تعمل.',
	vowelsFail: 'تعذّر تحميله. وبقية الاستماع تعمل.',
	here: 'وهي هنا',
	vowelAt: (r: string) => `راجع حركةً في ${r}`,
	getting: (n: number) => `يُجهَّز الاستماع لأول مرة… ${arNum(n)}٪`,
	noMic: 'الميكروفون غير متاح هنا',
	noEar: 'تعذّر بدء الاستماع',
	unheard: 'لم أسمع هذه الكلمة بوضوح',
	heardAs: 'كأنّي سمعت',
	fine: 'قلتُها صحيحة',
	weakT: 'كلمات تتعثّر فيها',
	weakHint: 'تُظلَّل تلقائيًا حين تلمحها أو تخطئ فيها، ويخفّ التظليل كلما أتقنتها',
	weakTip: 'ستبقى هذه الكلمة مظلّلة إلى أن تتقنها',
	unmark: 'أزل العلامة',
	clear: 'امسح الكل',
	sure: 'اضغط ثانيةً للمسح',
	none: 'لا شيء بعد',
	tip: 'المس كلمةً لتلمحها، أو رقم الآية لكشفها كلها',
	night: 'ليلي',
	day: 'نهاري',
	auto: 'تلقائي',
	theme: 'المظهر',
	tajwidOff: 'تُخفى أثناء الاختبار',
	settings: 'الإعدادات',
	close: 'إغلاق',
	lang: 'اللغة',
	notes: 'الحاشية',
	notesHint: 'أين تظهر الفوائد عند الضغط على كلمة',
	sheet: 'أسفل الصفحة',
	card: 'بجوار الكلمة',
	fold: 'بين السطور',
	tajwid: 'ألوان التجويد',
	sources: 'المصادر',
	nothing: 'بلا زيادة',
	hint: 'اضغط مطوّلًا على أي كلمة',
	srcW: 'المصدر: معاني الكلمات، مركز تفسير',
	srcA: 'المختصر في تفسير القرآن الكريم · الإعراب: مركز تفسير',
	srcS: 'الضوابط منقولة عن Quranpedia',
	noNight: 'لا يستطيع هذا المتصفّح عرضها ليلًا',
	offline: 'لم تُحفظ هذه الصفحة للقراءة بلا اتصال',
	next: 'الصفحة التالية',
	prev: 'الصفحة السابقة',
	book: 'المصحف',
	helper: 'إتقان عونٌ على المراجعة، ولا يغني عن التعلّم والمراجعة مع معلّم مُجاز.',
	privacy: 'الخصوصية',
	waqf: 'حركة تتغيّر عند الوقف',
	away: 'القراءة بلا اتصال',
	awayHint: (mb: number) => `ما فتحته من الصفحات محفوظ. لتنزيل المصحف كاملًا: ${arNum(mb)} م.ب تقريبًا.`,
	awayGet: 'نزّل',
	awayStop: 'أوقف',
	awayPart: (n: number) => `حُفظت ${arNum(n)} من ٦٠٤ صفحات`,
	awayAll: 'المصحف كاملًا محفوظ في هذا الجهاز',
	awayFull: 'لا تتّسع مساحة الجهاز لبقية الصفحات',
	awayFail: 'انقطع التنزيل. ما حُفظ باقٍ، ويمكنك المتابعة لاحقًا.',
};
const en: typeof ar = {
	find: 'Search',
	findWhat: 'Sura, 2:255, page, or Arabic words',
	page: (n: number) => `Page ${n}`,
	juz: (n: number) => `Juzʾ ${n}`,
	noFind: 'Nothing found',
	noText: 'The text to search in couldn’t load',
	firstOf: (n: number, all: number) => `The first ${n} of ${all}. Add a word to narrow it down.`,
	word: 'Word',
	ayah: 'Ayah',
	similar: 'Similar',
	root: 'Root',
	raghib: 'al-Rāghib, al-Mufradāt',
	meaning: 'Meaning',
	irab: 'Iʿrāb',
	full: 'Iʿrāb of the whole ayah',
	rule: 'Rule',
	why: 'Why they differ',
	others: 'Elsewhere in this ayah',
	test: 'Look-alike test',
	review: 'Murājaʿah',
	done: 'Done',
	plus: 'Reveal the next ayah',
	minus: 'Hide the last ayah',
	upTo: 'Reveal up to here',
	from: 'Hide from here',
	listen: 'Listen to my recitation',
	listening: 'Stop listening',
	listenTip: 'Recite, and the words appear as you say them. Your voice stays on this device.',
	listenTipV:
		'Recite, and the words appear as you say them. Your voice stays on this device unless you choose to share it.',
	vowels: 'Vowel check',
	vowelsHint:
		'Points out changed vowels after each ayah. It can be wrong. Downloads 55 MB from Quran Lab, which gets anonymous usage counts.',
	vowelsGet: (n: number) => `Downloading… ${n}%`,
	vowelsSlow: 'Paused: this device can’t keep up with you. The rest of listening still works.',
	vowelsFail: 'It couldn’t load. The rest of listening still works.',
	here: 'Here it is',
	vowelAt: (r: string) => `Check a vowel in ${r}`,
	getting: (n: number) => `Getting ready to listen, first time only… ${n}%`,
	noMic: 'The microphone isn’t available here',
	noEar: 'Listening couldn’t start',
	unheard: 'I didn’t hear this word clearly',
	heardAs: 'It sounded like',
	fine: 'I said it right',
	weakT: 'Words you miss',
	weakHint: 'Shaded when you peek or slip, and fading as you get them right',
	weakTip: 'This word stays shaded until you master it',
	unmark: 'Remove mark',
	clear: 'Clear all',
	sure: 'Tap again to clear',
	none: 'None yet',
	tip: 'Tap a word to peek, or an ayah number to show the whole ayah',
	night: 'Night',
	day: 'Day',
	auto: 'Auto',
	theme: 'Appearance',
	tajwidOff: 'Hidden during a test',
	settings: 'Settings',
	close: 'Close',
	lang: 'Language',
	notes: 'Notes',
	notesHint: 'Where they appear when you hold a word',
	sheet: 'Foot of the page',
	card: 'Beside the word',
	fold: 'Between the lines',
	tajwid: 'Tajwīd colours',
	sources: 'Sources',
	nothing: 'nothing added',
	hint: 'Press and hold any word',
	srcW: 'Word meanings: Tafsir Center, Quranic Arabic Corpus',
	srcA: 'al-Mukhtaṣar fī Tafsīr · Iʿrāb: Tafsir Center',
	srcS: 'Rules quoted from Quranpedia',
	noNight: 'This browser can’t show them at night',
	offline: 'This page isn’t saved for reading offline',
	next: 'Next page',
	prev: 'Previous page',
	book: 'Muṣḥaf',
	helper:
		'Itqaan is here to help you review. It doesn’t replace learning and reviewing with a certified teacher.',
	privacy: 'Privacy',
	waqf: 'Vowel changes if you stop here',
	awayPart: (n: number) => `${n} of 604 pages saved`,
	away: 'Reading offline',
	awayHint: (mb: number) => `Pages you’ve opened are saved. The whole muṣḥaf is about ${mb} MB to download.`,
	awayGet: 'Download',
	awayStop: 'Stop',
	awayAll: 'The whole muṣḥaf is saved on this device',
	awayFull: 'This device has no room for the rest',
	awayFail: 'The download was interrupted. What’s saved stays, and you can go on later.',
};

/** The words of the interface, in the language chosen: t().close */
export const t = () => (prefs.lang === 'en' ? en : ar);
export const by = <T>(arabic: T, english: T) => (prefs.lang === 'en' ? english : arabic);
export const num = (n: number) => (prefs.lang === 'en' ? String(n) : arNum(n));

const few = (n: number) => n % 100 >= 3 && n % 100 <= 10;
export const words = (n: number) =>
	prefs.lang === 'en'
		? `${n} word${n > 1 ? 's' : ''}`
		: n === 1
			? 'كلمة واحدة'
			: n === 2
				? 'كلمتان'
				: `${num(n)} ${few(n) ? 'كلمات' : 'كلمة'}`;
export const missedTimes = (n: number) =>
	prefs.lang === 'en'
		? `Missed ${n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`}`
		: `تعثّرت فيها ${n === 1 ? 'مرة واحدة' : n === 2 ? 'مرتين' : `${num(n)} ${few(n) ? 'مرات' : 'مرة'}`}`;

export const suraName = (n: number) => mushafIndex().surahs[n - 1][prefs.lang === 'en' ? 1 : 0];
/** "البقرة ٥٨" */
export const ref = (r: { s: number; a: number }) => `${suraName(r.s)} ${num(r.a)}`;
export const refOf = (k: string) => {
	const [s, a] = k.split(':').map(Number);
	return ref({ s, a });
};
