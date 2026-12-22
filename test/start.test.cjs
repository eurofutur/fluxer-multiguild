'use strict';
// The start of the page part: the settings, then the accounts, both from Fluxing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const EXTENSION = path.join(__dirname, '..', 'extension');

/** Runs the end of page-10 (settings and accounts) with stand-ins for Fluxing and the drawing code. */
function start({saved = null, accounts = {accounts: [], error: null}} = {}) {
	const calls = [];
	let changed = null;
	const state = {accounts: [], accountsError: null, order: [], hidden: [], options: {showDmStack: true, showBadges: true}, settingsLoaded: false};
	const fluxing = {
		skipRisky: false,
		settings: {read: async () => (calls.push('settings'), saved)},
		accounts: {read: async () => (calls.push('accounts'), accounts), onChange: (fn) => (changed = fn)},
		refreshSettings: () => {},
	};
	const source = fs.readFileSync(path.join(EXTENSION, 'page-10-wiring.js'), 'utf8');
	const part = source.slice(source.indexOf('window.__fluxerMultiguild ='));
	new Function('fluxing', 'state', 'window', 'schedule', 'refreshActivity', part)(fluxing, state, {}, () => calls.push(`draw:${state.settingsLoaded}`), () => {});
	return {state, calls, change: (value) => changed(value)};
}

const settled = () => new Promise(setImmediate);

test('the settings are read before anything is drawn', async () => {
	const page = start({saved: {order: ['b', 'a', 3], hidden: ['x'], options: {showBadges: false}}, accounts: {accounts: [{accountKey: 'a'}], error: null}});
	await settled();
	assert.deepEqual(page.calls, ['settings', 'accounts', 'draw:true']);
	assert.deepEqual(page.state.order, ['b', 'a']);
	assert.deepEqual(page.state.hidden, ['x']);
	assert.deepEqual(page.state.options, {showDmStack: true, showBadges: false});
});

test('a change of the cache replaces the accounts and keeps the settings', async () => {
	const page = start({saved: {order: ['a']}});
	await settled();
	page.change({accounts: [{accountKey: 'a'}, {accountKey: 'b'}], error: null});
	assert.equal(page.state.accounts.length, 2);
	assert.deepEqual(page.state.order, ['a']);
	page.change({accounts: [], error: 'unreadable'});
	assert.equal(page.state.accountsError, 'unreadable');
});

test('no main-process part, and every listed file exists', () => {
	const manifest = JSON.parse(fs.readFileSync(path.join(EXTENSION, 'manifest.json'), 'utf8'));
	assert.equal(manifest.main, undefined);
	assert.equal(manifest.diagnostics, undefined);
	for (const file of manifest.files) assert.ok(fs.existsSync(path.join(EXTENSION, file)), `${file} exists`);
});
