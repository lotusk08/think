import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HUB_APPS, openApp, readEmbed } from '../src/lib/hub-apps.js';

test('lists IO and the five apps, plan and write signing in through IO', () => {
	assert.deepEqual(HUB_APPS.map((a) => a.id), ['io', 'plan', 'write', 'think', 'why', 'thing', 'books']);
	assert.equal(HUB_APPS.find((a) => a.id === 'plan').href, 'https://io.stevehoang.com/hub/open/plan');
});

test('on its own, opens the other app in this tab and stays put for itself', () => {
	const went = [];
	openApp('think', 'why', (href) => went.push(href));
	openApp('think', 'think', (href) => went.push(href));
	assert.deepEqual(went, ['https://why.stevehoang.com/']);
});

test('takes embed from the address once, keeps the map in the hash, and needs a frame', () => {
	const held = new Map();
	const store = { getItem: (k) => held.get(k) ?? null, setItem: (k, v) => void held.set(k, v) };
	const paths = [];
	assert.equal(readEmbed('think', { href: 'https://think.test/?embed=1#map' }, store, (p) => paths.push(p), () => false), false);
	assert.deepEqual(paths, ['/#map']);
	assert.equal(readEmbed('think', { href: 'https://think.test/' }, store, (p) => paths.push(p), () => true), true);
});
