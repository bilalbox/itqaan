// A clock for what has to be on time also while the page is hidden. No frames are drawn then, and timers may come a second late, but
// while itqaan listens the microphone goes on bringing sound ten times a second.
const all = new Set<() => void>();

/** Sound arrived from the microphone. */
export function beat() {
	if (document.hidden) for (const f of [...all]) f();
}
/** Calls f on every frame, or every tenth of a second while nothing is drawn. Returns what ends it. */
export function often(f: () => void): () => void {
	let frame = requestAnimationFrame(function next() {
		frame = requestAnimationFrame(next);
		f();
	});
	const timer = setInterval(() => document.hidden && f(), 100);
	all.add(f);
	return () => {
		cancelAnimationFrame(frame);
		clearInterval(timer);
		all.delete(f);
	};
}
