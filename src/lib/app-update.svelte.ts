// A newer Android app, in the app itself: it fetches the file and Android asks the reader. Apps before 0.3 cannot, and have it
// downloaded by hand. A newer version of the site is another matter: update.svelte.ts.
import { appOffer, updateApp } from './pocket.ts';

export class AppUpdate {
	/** this app is older than the one there is to download */
	readonly due: boolean;
	/** getting: the file; asking: Android has it, and may be asking the reader; failed: it has to be done by hand */
	state = $state<'' | 'getting' | 'asking' | 'failed'>('');

	constructor(due = appOffer() === 'update') {
		this.due = due;
	}
	/** False where the app cannot do it. */
	apply = (): boolean => {
		if (this.state === 'getting') return true;
		const can = updateApp((how) => {
			this.state = how === 'declined' ? '' : how;
		});
		this.state = can ? 'getting' : 'failed';
		return can;
	};
}
export const appUpdate = new AppUpdate();
