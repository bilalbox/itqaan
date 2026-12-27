// A new version waits until the reader asks for it: with a stand-in for the browser's service workers.
import { beforeEach, expect, test, vi } from 'vitest';
import { Update } from '../../src/lib/update.svelte.ts';

class Worker extends EventTarget {
	said: unknown[] = [];
	constructor(public state: string) {
		super();
	}
	postMessage(x: unknown) {
		this.said.push(x);
	}
	becomes(state: string) {
		this.state = state;
		this.dispatchEvent(new Event('statechange'));
	}
}
class Registration extends EventTarget {
	waiting: Worker | null = null;
	installing: Worker | null = null;
	update = vi.fn(async () => {});
	finds(w: Worker) {
		this.installing = w;
		this.dispatchEvent(new Event('updatefound'));
	}
	installed(w: Worker) {
		this.installing = null;
		this.waiting = w;
		w.becomes('installed');
	}
}
let container: EventTarget & { controller: unknown };
let reg: Registration;
let reload: ReturnType<typeof vi.fn<() => void>>;
let update: Update;
const watch = () =>
	update.watch(
		container as unknown as ServiceWorkerContainer,
		reg as unknown as ServiceWorkerRegistration,
		reload,
	);
beforeEach(() => {
	container = Object.assign(new EventTarget(), { controller: {} as unknown });
	reg = new Registration();
	reload = vi.fn();
	update = new Update();
});

test('a version already waiting is told of, and so is one that arrives later, once it is all here', () => {
	reg.waiting = new Worker('installed');
	watch();
	expect(update.ready).toBe(true);

	update = new Update();
	reg = new Registration();
	watch();
	const next = new Worker('installing');
	reg.finds(next);
	expect(update.ready, 'still on its way').toBe(false);
	reg.installed(next);
	expect(update.ready).toBe(true);
});
test('the first visit is not an update', () => {
	container.controller = null;
	watch();
	const only = new Worker('installing');
	reg.finds(only);
	reg.installed(only);
	container.dispatchEvent(new Event('controllerchange'));
	expect(update.ready).toBe(false);
	expect(reload).not.toHaveBeenCalled();
});
test('it takes over only when asked, and the page is then loaded again, once', () => {
	const next = new Worker('installed');
	reg.waiting = next;
	watch();
	expect(next.said).toEqual([]);
	update.apply();
	update.apply();
	expect(update.applying).toBe(true);
	expect(next.said).toEqual([{ type: 'SKIP_WAITING' }]);
	expect(reload).not.toHaveBeenCalled();
	container.dispatchEvent(new Event('controllerchange'));
	container.dispatchEvent(new Event('controllerchange'));
	expect(reload).toHaveBeenCalledTimes(1);
});
test('updated from another tab: this one is not cut short, and only has to be loaded again', () => {
	reg.waiting = new Worker('installed');
	watch();
	reg.waiting = null;
	container.dispatchEvent(new Event('controllerchange'));
	expect(reload).not.toHaveBeenCalled();
	expect(update.ready).toBe(true);
	update.apply();
	expect(reload).toHaveBeenCalledTimes(1);
});
test('a new version is looked for again when itqaan is come back to, an hour later at the soonest', () => {
	vi.useFakeTimers();
	try {
		watch();
		update.look();
		expect(reg.update).not.toHaveBeenCalled();
		vi.advanceTimersByTime(3_600_000);
		update.look();
		update.look();
		expect(reg.update).toHaveBeenCalledTimes(1);
	} finally {
		vi.useRealTimers();
	}
});
