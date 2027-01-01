import { by } from './i18n.ts';

// Where everything on the page comes from, with the credit each source asks for. Fixed text of ours: safe to write as HTML.
const link = (href: string, ar: string, en: string, id = en) =>
	`<a href="${href}" target="_blank" rel="noopener">${by(ar, en, id)}</a>`;

export const sources = (): [string, string][] => [
	[
		by('صفحات المصحف', 'Muṣḥaf pages', 'Halaman mushaf'),
		`${by('خط مصحف المدينة، طبعة ١٤٢١هـ، مجمع الملك فهد لطباعة المصحف الشريف. توزيع الصفحات عن', 'Madīnah muṣḥaf typeface, 1421 AH edition, King Fahd Glorious Quran Printing Complex. Page layout from', 'Huruf mushaf Madinah, edisi 1421 H, Kompleks Percetakan Al-Qur’an Raja Fahd. Tata letak halaman dari')} ${link('https://quran.com', 'Quran.com', 'Quran.com')}`,
	],
	[
		by('ألوان التجويد', 'Tajwīd colours', 'Warna tajwid'),
		`${by('خط المجمع (الإصدار الرابع). طوّر ألوانه', 'The Complex’s V4 typeface. Its colours were developed by', 'Huruf Kompleks Raja Fahd (V4). Warnanya dikembangkan oleh')} ${link('https://zoopernet.com', 'أيمن صديقي', 'Ayman Siddiqui')} ${by('مع رانيا وآمنة ونويد أحمد ومحمد زاهد وطوبى وأنزا، صدقةً جارية، على منهج مصحف التجويد لدار المعرفة وم. طه صبحي. الخط عن Quran.com، ودرجات الألوان هنا من اختيارنا.', 'with Rania, Amena, Naveed Ahmed, Mohammed Zahid, Tooba and Anza, as ṣadaqah jāriyah, after the Tajwīd Muṣḥaf of Dār al-Maʿrifah and Dr. Eng. Taha Subhi. Font via Quran.com; the shades here are ours.', 'bersama Rania, Amena, Naveed Ahmed, Mohammed Zahid, Tooba, dan Anza, sebagai sedekah jariah, mengikuti Mushaf Tajwid Dar al-Ma’rifah dan Dr. Ir. Taha Subhi. Huruf melalui Quran.com; corak warna di sini pilihan kami.')}`,
	],
	[
		by('معاني الكلمات', 'Word meanings', 'Arti kata (bahasa Arab)'),
		`${link('https://tafsir.net/', 'مركز تفسير للدراسات القرآنية', 'Tafsir Center for Quranic Studies', 'Markaz Tafsir untuk Studi Al-Qur’an')} (CC BY 4.0)`,
	],
	[
		by(
			'الترجمة الإنجليزية للكلمات، والجذور',
			'English glosses and roots',
			'Arti kata bahasa Inggris dan akar kata',
		),
		`${link('https://corpus.quran.com', 'Quranic Arabic Corpus', 'Quranic Arabic Corpus')}${by('، كايس دوكس. الترجمة من جمع شهناز شيخ وكوثر خطري (GPL)', ', Kais Dukes. Glosses compiled by Shehnaz Shaikh and Kausar Khatri (GPL)', ', Kais Dukes. Arti kata disusun oleh Shehnaz Shaikh dan Kausar Khatri (GPL)')}`,
	],
	[
		by('المفردات في غريب القرآن', 'al-Mufradāt fī Gharīb al-Qurʾān', 'Al-Mufradat fi Gharib al-Qur’an'),
		`${by('الراغب الأصفهاني، ت. صفوان الداوودي. النص عن', 'al-Rāghib al-Iṣfahānī, ed. Ṣafwān al-Dāwūdī. Text from', 'Ar-Raghib al-Ashfahani, ed. Shafwan ad-Dawudi. Teks dari')} ${link('https://github.com/OpenITI/0525AH', 'OpenITI', 'OpenITI')} ${by('(CC BY-NC-SA 4.0)، وتُختصر المواد الطويلة', '(CC BY-NC-SA 4.0); long entries are shortened', '(CC BY-NC-SA 4.0); entri panjang dipersingkat')}`,
	],
	[
		by('التفسير', 'Tafsir', 'Tafsir'),
		`${by('المختصر في تفسير القرآن الكريم، مركز تفسير، عن', 'al-Mukhtaṣar fī Tafsīr al-Qurʾān al-Karīm, Tafsir Center, via', 'Al-Mukhtashar fi Tafsir al-Qur’an al-Karim, Markaz Tafsir, edisi Indonesia V1.0.0 (23 Januari 2017), melalui')} ${link('https://quranenc.com', 'QuranEnc.com', 'QuranEnc.com')}`,
	],
	[
		by('الإعراب', 'Iʿrāb', 'I’rab'),
		`${link('https://tafsir.net/', 'مركز تفسير للدراسات القرآنية', 'Tafsir Center for Quranic Studies', 'Markaz Tafsir untuk Studi Al-Qur’an')} (CC BY 4.0)`,
	],
	[
		by('المتشابهات', 'Look-alikes', 'Ayat-ayat mirip'),
		`${by('الآيات المتشابهة والعبارات المشتركة عن', 'Pairs and recurring phrases from', 'Pasangan ayat dan frasa berulang dari')} ${link('https://quranpedia.net/', 'الموسوعة القرآنية Quranpedia', 'Quranpedia')} ${by('و', 'and', 'dan')}${by('', ' ')}${link('https://github.com/Waqar144/Quran_Mutashabihat_Data', 'Waqar144', 'Waqar144')} ${by('(CC0). وتجمع ضوابط Quranpedia وتوجيهاتها ملاحظاتٍ لعلماء معاصرين (مثل د. دريد الموصلي) ومواقع قرآنية وملاحظاتٍ للحفّاظ دون نسبةٍ لمصدر (دون عزوٍ لكل كتاب أو مرفق). أما تحديد موضع الاختلاف كلمةً كلمةً ومجموعات فواتح السور فمن عمل هذا التطبيق.', '(CC0). Rules and explanations from Quranpedia gather notes by contemporary scholars (such as Dr. Durayd al-Mawṣilī), Quran-study sites, and unattributed ḥuffāẓ notes (without individual book or attachment citations). The word-by-word comparison and surah-opening groups are worked out by this app.', '(CC0). Kaidah dan penjelasan dari Quranpedia menghimpun catatan ulama kontemporer (seperti Dr. Durayd al-Mawṣilī), situs studi Al-Qur’an, dan catatan para penghafal tanpa sumber (tanpa rujukan kitab atau lampiran tersendiri). Perbandingan kata demi kata dan kelompok pembuka surah disusun oleh aplikasi ini.')}`,
	],
	[
		by('القراء', 'Reciters', 'Qari'),
		`${by('إبراهيم الأخضر، ومحمود خليل الحصري، وعلي الحذيفي، وسعود الشريم، وصابر عبد الحكم. تسجيلات السور من', 'Ibrahim al-Akhdar, Mahmoud Khalil al-Husary, Ali al-Hudhaify, Saud al-Shuraim and Saber Abdulhakam. Surahs from', 'Ibrahim al-Akhdar, Mahmud Khalil al-Husary, Ali al-Hudzaifi, Saud asy-Syuraim, dan Shabir Abdul Hakam. Rekaman surah dari')} ${link('https://mp3quran.net', 'MP3Quran', 'MP3Quran')}${by('، مصغّرةً وموضوعةً على خادم إتقان، والآيات المفردة من', ', made smaller and kept on itqaan’s server; single ayat from', ', diperkecil dan disimpan di server itqaan; ayat satuan dari')} ${link('https://everyayah.com', 'EveryAyah', 'EveryAyah')}${by('، وحقوقها لأصحابها. توقيت الكلمات عن', '; the recordings belong to their owners. Word timings from', '; hak rekaman ada pada pemiliknya. Waktu kata dari')} ${link('https://huggingface.co/datasets/quranlab/quran-audio', 'Quran Lab', 'Quran Lab')} ${by('و', 'and', 'dan')}${by('', ' ')}${link('https://github.com/cpfair/quran-align', 'quran-align', 'quran-align')} ${by('(CC BY 4.0)، مع تصحيحات يسيرة، وتوقيت تلاوة صابر عبد الحكم مستخرج منها', '(CC BY 4.0), with a few corrections; those of Saber Abdulhakam are worked out from them', '(CC BY 4.0), dengan sedikit koreksi; waktu kata Shabir Abdul Hakam diturunkan darinya')}`,
	],
	[
		by('الاستماع إلى التلاوة', 'Listening to recitation', 'Mendengarkan bacaan'),
		`${link('https://sdk.quranlab.ai', 'TajweedFormer', 'TajweedFormer')} ${by('من Quran Lab، وهو وقف (رخصة NPL-1.3، مجاني دائمًا). يعمل النموذج في جهازك. ينبّهك إلى كلمة أو حرف سقط، وحركة تغيّرت أو سقطت أو زيدت، ولفظٍ من موضع متشابه، وقد يخطئ، ولا يفحص التجويد.', 'by Quran Lab, a waqf (NPL-1.3, always free). The model runs on your device. It points out a word or letter left out, a vowel changed, dropped or added, and the wording of a look-alike ayah said instead. It can be wrong, and it does not check tajwīd.', 'oleh Quran Lab, sebuah wakaf (NPL-1.3, selalu gratis). Modelnya berjalan di perangkat Anda. Ia menunjukkan kata atau huruf yang tertinggal, harakat yang berubah, hilang, atau bertambah, dan lafaz ayat mirip yang terucap. Ia bisa salah, dan tidak memeriksa tajwid.')}`,
	],
	[
		by('خطوط النصوص', 'Text typefaces', 'Huruf teks'),
		by(
			'خط حفص العثماني لمجمع الملك فهد، و Noto Naskh Arabic و Literata (رخصة OFL)',
			'KFGQPC Uthmanic Hafs; Noto Naskh Arabic and Literata (OFL)',
			'KFGQPC Uthmanic Hafs; Noto Naskh Arabic dan Literata (OFL)',
		),
	],
];
