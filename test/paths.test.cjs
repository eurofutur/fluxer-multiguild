'use strict';
const assert = require('node:assert');
const path = require('node:path');
const test = require('node:test');
const {pluginDir, logDir, profileParent} = require('../plugin/paths.cjs');

test('Linux paths follow the XDG variables', () => {
	const env = {XDG_DATA_HOME: '/d', XDG_STATE_HOME: '/s', XDG_CONFIG_HOME: '/c'};
	assert.strictEqual(pluginDir('linux', env), path.join('/d', 'fluxer-multiguild'));
	assert.strictEqual(logDir('linux', env), path.join('/s', 'fluxer-multiguild'));
	assert.strictEqual(profileParent('linux', env), '/c');
});

test('Windows paths are in the local and roaming application data', () => {
	const env = {LOCALAPPDATA: '/local', APPDATA: '/roaming'};
	assert.strictEqual(pluginDir('win32', env), path.join('/local', 'fluxer-multiguild'));
	assert.strictEqual(logDir('win32', env), path.join('/local', 'fluxer-multiguild', 'logs'));
	assert.strictEqual(profileParent('win32', env), '/roaming');
});

test('the shim looks for the plugin in the same place', () => {
	const shim = require('node:fs').readFileSync(path.join(__dirname, '..', 'shim', 'index.js'), 'utf8');
	assert.match(shim, /process\.env\.LOCALAPPDATA/);
	assert.match(shim, /XDG_DATA_HOME/);
	assert.match(shim, /'fluxer-multiguild', 'main\.cjs'/);
});
