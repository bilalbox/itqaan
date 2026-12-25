import { hasLab } from '../listen/lab.svelte.ts';
import { prefs } from './prefs.svelte.ts';

// Where everything on the page comes from, with the credit each source asks for. Fixed text of ours: safe to write as HTML.
const by = (ar: string, en: string) => (prefs.lang === 'en' ? en : ar);
const link = (href: string, ar: string, en: string) =>
	`<a href="${href}" target="_blank" rel="noopener">${by(ar, en)}</a>`;

export const sources = (): [string, string][] => [
	[
		by('صفحات المصحف', 'Muṣḥaf pages'),
		`${by('خط مصحف المدينة، طبعة ١٤٢١هـ، مجمع الملك فهد لطباعة المصحف الشريف. توزيع الصفحات عن', 'Madīnah muṣḥaf typeface, 1421 AH edition, King Fahd Glorious Quran Printing Complex. Page layout from')} ${link('https://quran.com', 'Quran.com', 'Quran.com')}`,
	],
	[
		by('ألوان التجويد', 'Tajwīd colours'),
		`${by('خط المجمع (الإصدار الرابع). طوّر ألوانه', 'The Complex’s V4 typeface. Its colours were developed by')} ${link('https://zoopernet.com', 'أيمن صديقي', 'Ayman Siddiqui')} ${by('مع رانيا وآمنة ونويد أحمد ومحمد زاهد وطوبى وأنزا، صدقةً جارية، على منهج مصحف التجويد لدار المعرفة وم. طه صبحي. الخط عن Quran.com، ودرجات الألوان هنا من اختيارنا.', 'with Rania, Amena, Naveed Ahmed, Mohammed Zahid, Tooba and Anza, as ṣadaqah jāriyah, after the Tajwīd Muṣḥaf of Dār al-Maʿrifah and Dr. Eng. Taha Subhi. Font via Quran.com; the shades here are ours.')}`,
	],
	[
		by('معاني الكلمات', 'Word meanings'),
		`${link('https://tafsir.net/', 'مركز تفسير للدراسات القرآنية', 'Tafsir Center for Quranic Studies')} (CC BY 4.0)`,
	],
	[
		by('الترجمة الإنجليزية للكلمات، والجذور', 'English glosses and roots'),
		`${link('https://corpus.quran.com', 'Quranic Arabic Corpus', 'Quranic Arabic Corpus')}${by('، كايس دوكس. الترجمة من جمع شهناز شيخ وكوثر خطري (GPL)', ', Kais Dukes. Glosses compiled by Shehnaz Shaikh and Kausar Khatri (GPL)')}`,
	],
	[
		by('المفردات في غريب القرآن', 'al-Mufradāt fī Gharīb al-Qurʾān'),
		`${by('الراغب الأصفهاني، ت. صفوان الداوودي. النص عن', 'al-Rāghib al-Iṣfahānī, ed. Ṣafwān al-Dāwūdī. Text from')} ${link('https://github.com/OpenITI/0525AH', 'OpenITI', 'OpenITI')} ${by('(CC BY-NC-SA 4.0)، وتُختصر المواد الطويلة', '(CC BY-NC-SA 4.0); long entries are shortened')}`,
	],
	[
		by('التفسير', 'Tafsir'),
		`${by('المختصر في تفسير القرآن الكريم، مركز تفسير، عن', 'al-Mukhtaṣar fī Tafsīr al-Qurʾān al-Karīm, Tafsir Center, via')} ${link('https://quranenc.com', 'QuranEnc.com', 'QuranEnc.com')}`,
	],
	[
		by('الإعراب', 'Iʿrāb'),
		`${link('https://tafsir.net/', 'مركز تفسير للدراسات القرآنية', 'Tafsir Center for Quranic Studies')} (CC BY 4.0)`,
	],
	[
		by('المتشابهات', 'Look-alikes'),
		`${by('الآيات المتشابهة عن', 'Pairs from')} ${link('https://quranpedia.net/', 'الموسوعة القرآنية Quranpedia', 'Quranpedia')} ${by('و', 'and')}${prefs.lang === 'en' ? ' ' : ''}${link('https://github.com/Waqar144/Quran_Mutashabihat_Data', 'Waqar144', 'Waqar144')} ${by('(CC0)، والضوابط والتوجيه عن Quranpedia. أما تحديد موضع الاختلاف كلمةً كلمةً فمن عمل هذا التطبيق.', '(CC0); rules and explanations from Quranpedia. The word-by-word comparison is worked out by this app.')}`,
	],
	[
		by('الاستماع إلى التلاوة', 'Listening to recitation'),
		`${link('https://huggingface.co/Abdou/quran-asr-tiny', 'quran-asr-tiny', 'quran-asr-tiny')} ${by('(رخصة MIT) على', '(MIT), run on your device by')} ${link('https://onnxruntime.ai', 'ONNX Runtime Web', 'ONNX Runtime Web')} ${by('(رخصة MIT)، ويعمل كلّه في جهازك. يسمع الحروف دون الحركات، فلا يكشف خطأ التشكيل ولا التجويد.', '(MIT). It hears letters, not vowels, so it can’t catch vowel or tajwīd mistakes.')}`,
	],
	...(hasLab
		? ([
				[
					by('تدقيق الحركات', 'Vowel check'),
					`${link('https://sdk.quranlab.ai', 'TajweedFormer', 'TajweedFormer')} ${by('من Quran Lab، وهو وقف (رخصة NPL-1.3، مجاني دائمًا). يعمل النموذج في جهازك.', 'by Quran Lab, a waqf (NPL-1.3, always free). The model runs on your device.')}`,
				],
			] as [string, string][])
		: []),
	[
		by('خطوط النصوص', 'Text typefaces'),
		by(
			'خط حفص العثماني لمجمع الملك فهد، و Noto Naskh Arabic و Literata (رخصة OFL)',
			'KFGQPC Uthmanic Hafs; Noto Naskh Arabic and Literata (OFL)',
		),
	],
];
