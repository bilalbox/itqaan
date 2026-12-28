// What is kept on the device, when two tabs share it.
import { expect, test, vi } from 'vitest';
import { Kept } from '../../src/lib/kept.svelte.ts';
import { onDevice } from './device.ts';

const read = (text: string | null): string[] => {
	const x: unknown = JSON.parse(text ?? '[]');
	return Array.isArray(x) ? x : [];
};
const tab = () => new Kept('list', read);
const add = (x: string) => (xs: string[]) => [...xs, x];

test('a change is made to what another tab kept last, told of it or not', () => {
	const storage = onDevice();
	const [a, b] = [tab(), tab()];
	a.change(add('a'));
	b.change(add('b'));
	expect(b.now).toEqual(['a', 'b']);
	expect(read(storage.getItem('list'))).toEqual(['a', 'b']);
});

test('what another tab changed is taken in when it is told of, and once', () => {
	onDevice();
	const [a, b] = [tab(), tab()];
	const told = vi.fn();
	b.onTaken(told);
	a.change(add('a'));
	b.heed({ key: 'another' });
	expect([b.now, told.mock.calls.length]).toEqual([[], 0]);
	b.heed({ key: 'list' });
	b.heed({ key: 'list' });
	expect([b.now, told.mock.calls.length]).toEqual([['a'], 1]);
});

test('word of a change that is older than one made here undoes nothing', () => {
	onDevice();
	const [a, b] = [tab(), tab()];
	a.change(add('a'));
	b.change(add('b')); // and only now is b told of a's
	b.heed({ key: 'list' });
	expect(b.now).toEqual(['a', 'b']);
});

test('all of the storage cleared in another tab is cleared here', () => {
	const storage = onDevice();
	const a = tab();
	a.change(add('a'));
	storage.clear();
	a.heed({ key: null });
	expect(a.now).toEqual([]);
});

test('with no room, or storage blocked, it is so until itqaan is closed', () => {
	const storage = onDevice();
	const full = tab();
	storage.setItem = () => {
		throw Error('full');
	};
	full.change(add('a'));
	full.change(add('b'));
	expect(full.now).toEqual(['a', 'b']);
	vi.stubGlobal('localStorage', undefined);
	const blocked = tab();
	blocked.change(add('a'));
	blocked.change(add('b'));
	expect(blocked.now).toEqual(['a', 'b']);
});

test('nothing is written when nothing changed', () => {
	const storage = onDevice();
	const set = vi.spyOn(storage, 'setItem');
	tab().change((xs) => xs);
	expect(set).not.toHaveBeenCalled();
});
