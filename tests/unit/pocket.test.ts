import { expect, test } from 'vitest';
import {
	appOffer,
	beginListen,
	beginVoice,
	end,
	inPocket,
	Lifeline,
	type PocketAction,
	pause,
	updateControls,
} from '../../src/lib/pocket.ts';

/** blocks of a tenth of a second, from a time on in ms: what each of them changed */
const feed = (x: Lifeline, dead: boolean, n: number, from: number) =>
	Array.from({ length: n }, (_, i) => x.hears(dead, 0.1, from + i * 100)).filter(Boolean);

test('nothing but zeros for five seconds: the microphone is gone, and it is said once', () => {
	const x = new Lifeline(0);
	expect(feed(x, false, 50, 0)).toEqual([]);
	expect(feed(x, true, 48, 5000)).toEqual([]);
	expect(feed(x, true, 100, 9800)).toEqual(['gone']);
	expect(feed(x, false, 50, 19_800)).toEqual(['back']);
});
test('a moment of zeros is not the end of it', () => {
	const x = new Lifeline(0);
	for (let i = 0; i < 10; i++) {
		expect(feed(x, true, 20, i * 3000)).toEqual([]);
		expect(feed(x, false, 1, i * 3000 + 2000)).toEqual([]);
	}
});
test('no sound arrives at all: gone too, until it does', () => {
	const x = new Lifeline(0);
	feed(x, false, 10, 0);
	expect(x.still(2000)).toBeNull();
	expect(x.still(6000)).toBe('gone');
	expect(x.still(7000)).toBeNull();
	expect(feed(x, false, 3, 8000)).toEqual(['back']);
});
test('gone, then only zeros arrive: it is not back', () => {
	const x = new Lifeline(0);
	expect(x.still(6000)).toBe('gone');
	expect(feed(x, true, 5, 7000)).toEqual([]);
	expect(feed(x, false, 1, 7500)).toEqual(['back']);
});

test('Voice mode pocket contract: notifies shell, forwards lock-screen actions, and degrades on older shells', () => {
	const target = new EventTarget();
	const prevAdd = globalThis.addEventListener;
	const prevRemove = globalThis.removeEventListener;
	globalThis.addEventListener = target.addEventListener.bind(target) as typeof addEventListener;
	globalThis.removeEventListener = target.removeEventListener.bind(target) as typeof removeEventListener;
	const g = globalThis as { Shell?: unknown };
	const prevShell = g.Shell;
	try {
		const calls: unknown[][] = [];
		const actions: PocketAction[] = [];
		g.Shell = {
			listening: (on: boolean) => {
				calls.push(['listening', on]);
				return on;
			},
			controls: (...args: unknown[]) => calls.push(['controls', ...args]),
		};
		beginVoice((a) => actions.push(a));
		expect(inPocket()).toBe(true);
		updateControls({
			title: 'Al-Baqarah 58',
			subtitle: 'Listening to you',
			paused: false,
			prevLabel: 'Back an ayah',
			nextLabel: 'Prompt me',
			pauseLabel: 'Pause',
			stopLabel: 'Finish',
		});
		for (const ev of ['itqaan-toggle', 'itqaan-prev', 'itqaan-next', 'itqaan-stop'])
			target.dispatchEvent(new Event(ev));
		expect(actions).toEqual(['toggle', 'prev', 'next', 'stop']);
		expect(calls).toContainEqual([
			'controls',
			'Al-Baqarah 58',
			'Listening to you',
			false,
			'Back an ayah',
			'Prompt me',
			'Pause',
			'Finish',
		]);
		end();
		expect(inPocket()).toBe(false);
		actions.length = 0;
		target.dispatchEvent(new Event('itqaan-prev'));
		expect(actions, 'listeners removed on end').toEqual([]);

		// Paused: the service and its controls stay, and going on does not begin a new one, which a locked phone may refuse
		beginVoice((x) => actions.push(x));
		calls.length = 0;
		pause();
		expect(inPocket()).toBe(true);
		target.dispatchEvent(new Event('itqaan-toggle'));
		beginVoice((x) => actions.push(x));
		target.dispatchEvent(new Event('itqaan-toggle'));
		expect([actions.splice(0), calls]).toEqual([['toggle', 'toggle'], []]);
		end();

		// Older wrapper without controls() still carries and handles stop
		g.Shell = { listening: (on: boolean) => on };
		beginVoice((a) => actions.push(a));
		expect(inPocket()).toBe(true);
		updateControls({
			title: 'x',
			subtitle: 'y',
			paused: false,
			prevLabel: 'p',
			nextLabel: 'n',
			pauseLabel: 'pa',
			stopLabel: 's',
		});
		target.dispatchEvent(new Event('itqaan-stop'));
		expect(actions).toEqual(['stop']);
		pause();
		expect(inPocket(), 'nothing there to go on with').toBe(false);
	} finally {
		globalThis.addEventListener = prevAdd;
		globalThis.removeEventListener = prevRemove;
		g.Shell = prevShell;
	}
});

test('Listen has a service of its own, that asks for no microphone, and older apps go without', () => {
	const target = new EventTarget();
	const prev = [globalThis.addEventListener, globalThis.removeEventListener] as const;
	globalThis.addEventListener = target.addEventListener.bind(target) as typeof addEventListener;
	globalThis.removeEventListener = target.removeEventListener.bind(target) as typeof removeEventListener;
	const g = globalThis as { Shell?: unknown };
	const prevShell = g.Shell;
	try {
		const calls: unknown[] = [];
		const actions: PocketAction[] = [];
		const listening = (on: boolean) => {
			calls.push(on);
			return on;
		};
		g.Shell = { listening, playing: () => calls.push('playing') > 0 };
		beginListen((a) => actions.push(a));
		beginListen((a) => actions.push(a)); // gone on with, after a pause
		expect(inPocket()).toBe(true);
		target.dispatchEvent(new Event('itqaan-toggle'));
		expect(actions, 'told once').toEqual(['toggle']);
		end();
		expect([calls, inPocket()]).toEqual([['playing', false], false]);

		calls.length = 0;
		g.Shell = { listening };
		beginListen(() => {});
		expect([calls, inPocket()], 'never the microphone').toEqual([[], false]);
	} finally {
		[globalThis.addEventListener, globalThis.removeEventListener] = prev;
		g.Shell = prevShell;
	}
});

test('the Android app is offered to browsers on Android, and to older apps', () => {
	const g = globalThis as { Shell?: unknown };
	const android = 'Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0.0.0 Mobile';
	const at = (Shell: unknown, released: number, agent = android) => {
		g.Shell = Shell;
		return appOffer(released, agent);
	};
	const app = (version: string) => ({ version: () => version });
	try {
		expect(at(undefined, 0), 'nothing to download yet').toBe(null);
		expect(at(undefined, 100)).toBe('get');
		expect(at(undefined, 100, 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)')).toBe(null);
		expect(at(app('0.2 (99, 318fbe5)'), 100)).toBe('update');
		expect(at(app('0.2 (100, 318fbe5)'), 100)).toBe(null);
		expect(at(app('0.2 (101, 318fbe5+)'), 100), 'built since').toBe(null);
		expect(at({}, 100), 'too old to say').toBe('update');
		expect(at(app('0.2 (99, 318fbe5)'), 0)).toBe(null);
	} finally {
		delete g.Shell;
	}
});
