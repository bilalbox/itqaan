// What a sitting can be controlled with when its screen is not looked at: the browser's media controls, and the lock screen and
// notification of the Android app.
import { type PocketAction, updateControls } from './pocket.ts';

export interface Controls {
	/** the place */
	title: string;
	status: string;
	/** Listen, Hear me recite or Ask me */
	act: string;
	paused: boolean;
	labels: Record<PocketAction, string>;
	press(action: PocketAction): void;
}

export function showControls({ title, status, act, paused, labels, press }: Controls) {
	updateControls({
		title,
		subtitle: status,
		paused,
		prevLabel: labels.prev,
		nextLabel: labels.next,
		pauseLabel: labels.toggle,
		stopLabel: labels.stop,
	});
	const m = navigator.mediaSession;
	if (!m) return;
	m.metadata = new MediaMetadata({
		title,
		artist: act,
		album: 'إتقان',
		artwork: [{ src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
	});
	m.playbackState = paused ? 'paused' : 'playing';
	m.setActionHandler('play', () => paused && press('toggle'));
	m.setActionHandler('pause', () => !paused && press('toggle'));
	m.setActionHandler('previoustrack', () => press('prev'));
	m.setActionHandler('nexttrack', () => press('next'));
	m.setActionHandler('stop', () => press('stop'));
}
export function clearControls() {
	const m = navigator.mediaSession;
	if (!m) return;
	m.metadata = null;
	m.playbackState = 'none';
	for (const a of ['play', 'pause', 'previoustrack', 'nexttrack', 'stop'] as const)
		m.setActionHandler(a, null);
}
