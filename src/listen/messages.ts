/** What passes between the page and the worker that follows a recitation. */
export interface Expected {
	/** a word as the mushaf writes it */
	t: string;
	/** it opens an ayah */
	a: boolean;
	/** its ayah, "2:58" */
	k: string;
}
/** A look-alike wording worth listening for: at word i, in place of n words. */
export interface Swap {
	i: number;
	n: number;
	alts: string[][];
}
export type Heard =
	| { type: 'word'; i: number; t0: number; t1: number }
	| { type: 'skip'; i: number }
	| { type: 'swap'; i: number; n: number; alt: string }
	| { type: 'move'; from: number; to: number };
/** One ayah as it was recited, for the vowel check. stops: words after which the reader stopped. */
export interface Take {
	k: string;
	words: number;
	stops: number[];
	pcm: Float32Array<ArrayBuffer>;
}
export type ToWorker =
	| { type: 'start'; rate: number; base: string }
	| { type: 'text'; words: Expected[]; swaps: Swap[]; pos: number; turn: number }
	| { type: 'more'; words: Expected[]; swaps: Swap[] }
	| { type: 'seek'; pos: number; turn: number }
	| { type: 'takes'; on: boolean }
	| { type: 'audio'; x: Float32Array }
	| { type: 'stop' };
export type FromWorker =
	| { type: 'load'; part: number }
	| { type: 'ready' }
	| { type: 'error'; message: string }
	| { type: 'heard'; ev: Heard[]; turn: number }
	| ({ type: 'take' } & Take);
