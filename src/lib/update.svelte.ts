// A newer itqaan: fetched by the service worker, which then waits. It takes over only when the reader asks, as the page is loaded
// again for it, which would cut a recitation short.

/** how long after looking for a newer version it is looked for again, in ms */
const AGAIN = 3_600_000;

export class Update {
	/** all of a newer version is here */
	ready = $state(false);
	/** asked for, and about to be loaded */
	applying = $state(false);
	#registration: ServiceWorkerRegistration | null = null;
	#reload = () => {};
	#looked = 0;

	watch(container: ServiceWorkerContainer, registration: ServiceWorkerRegistration, reload: () => void) {
		this.#registration = registration;
		this.#reload = reload;
		this.#looked = Date.now(); // the browser looks when the page is opened
		let first = !container.controller; // what is installed on the first visit is this version
		const follow = (worker: ServiceWorker | null) => {
			if (!worker) return;
			const see = () => {
				if (worker.state === 'installed' && !first) this.ready = true;
			};
			see();
			worker.addEventListener('statechange', see);
		};
		follow(registration.waiting);
		follow(registration.installing);
		registration.addEventListener('updatefound', () => follow(registration.installing));
		container.addEventListener('controllerchange', () => {
			if (first) first = false;
			else if (this.applying) this.#again();
			else this.ready = true; // another tab asked for it: this one is still the old version
		});
	}
	#again() {
		const reload = this.#reload;
		this.#reload = () => {};
		reload();
	}
	/** Looks for a newer version, unless it was done lately: an installed itqaan may stay open for days. */
	look() {
		if (!this.#registration || Date.now() - this.#looked < AGAIN) return;
		this.#looked = Date.now();
		this.#registration.update().catch(() => {}); // no connection
	}
	apply() {
		if (!this.ready || this.applying) return;
		this.applying = true;
		const waiting = this.#registration?.waiting;
		if (waiting) waiting.postMessage({ type: 'SKIP_WAITING' });
		else this.#again();
	}
}
export const update = new Update();
