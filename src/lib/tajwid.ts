/** Our shades for the 16 colours of the tajwid font: [slot, by day, by night, Arabic, English, Indonesian]. The font files are never changed. */
export const LEGEND: readonly [number, string, string, string, string, string][] = [
	[3, '#a30d0d', '#ff5c50', 'مدّ لازم ٦ حركات', 'Madd, 6 counts', 'Mad, 6 harakat'],
	[9, '#e3201b', '#ff9a94', 'مدّ ٤ أو ٥ حركات', 'Madd, 4 or 5', 'Mad, 4 atau 5'],
	[4, '#d9650a', '#ff9f4a', 'مدّ ٢ أو ٤ أو ٦', 'Madd, 2, 4 or 6', 'Mad, 2, 4, atau 6'],
	[5, '#a57c00', '#e6c65a', 'مدّ حركتان', 'Madd, 2 counts', 'Mad, 2 harakat'],
	[6, '#0b8a1c', '#4fce6b', 'غنّة وإخفاء', 'Ghunnah, ikhfāʾ', 'Gunnah, ikhfa'],
	[8, '#1486d8', '#53cdf5', 'قلقلة', 'Qalqalah', 'Qalqalah'],
	[7, '#3440d0', '#8fa2ff', 'تفخيم', 'Heavy letter', 'Huruf tebal'],
	[15, '#8d8f88', '#858b83', 'إدغام أو لا يُلفظ', 'Merged or silent', 'Lebur atau tak dibaca'],
];

export function palette(night: boolean): string[] {
	const c: string[] = Array(16).fill(night ? '#ebe6d9' : '#12110d');
	for (const [slot, day, dark] of LEGEND) c[slot] = night ? dark : day;
	c[1] = c[2] = c[15];
	c[14] = night ? '#858b83' : '#8d8f88'; // the box round a vowel that changes at a waqf
	c[10] = c[11] = night ? '#5fcab5' : '#0a6a5c';
	c[12] = night ? '#1f3a35' : '#dcebe4';
	return c;
}

const TINY =
	'd09GMgABAAAAAAEEAAwAAAAAArwAAAC3AAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIhgjEgZgADQKSEwBNgIkAwgLCAAEIAU8ByAb5wEYLgrsZuIMtQfshCAZ/gkw8fS2cG92PhQCaSG5+BqFRdSaE8KiFGtcE32Kpw0g0euVVHD+J365wXFEAa6yw4oTTBhPvCaw51CkKLv2QwRXHCKIBSKCK3hqd/RihAF+R5zOgiPgrmGhOFRwGHeMEZxP2LMAKHhF8YkbYEBEZiaXb9htm10QhK+/j7v1W7vh/5cedzfUAqEbxQDudAOCGgELgGz8CIggYImozLtYlo9V5sHDkgUAAAA=';

/**
 * Can this browser recolour a font? Draws a tiny one of ours, black in the file and white by CSS. Where it cannot, night keeps
 * the plain page: the font's own day colours would be black on black.
 */
export async function recolours(): Promise<boolean> {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><style>@font-face{font-family:C;src:url(data:font/woff2;base64,${TINY})}@font-palette-values --c{font-family:C;override-colors:0 #fff}text{font:8px C;font-palette:--c}</style><path fill="red" d="M0 0h8v8H0z"/><text y="8">x</text></svg>`;
	try {
		for (let i = 0; i < 6; i++) {
			const im = new Image();
			im.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
			await im.decode();
			const c = document.createElement('canvas').getContext('2d')!;
			c.drawImage(im, 0, 0);
			const [r, g] = c.getImageData(4, 4, 1, 1).data;
			if (r < 128) return false;
			if (g > 128) return true;
			await new Promise((ok) => setTimeout(ok, 40)); // still red: the tiny font was not ready for this drawing
		}
	} catch {}
	return false;
}
