'use strict';
// Personal notes of the other accounts, and the question asked before a call is cut.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', 'extension', file), 'utf8');

/** The switching code and the call code, with stand-ins for the drawing. */
function page({voice = null, confirmLeaveCall = true} = {}) {
	const state = {
		accounts: [],
		options: {confirmLeaveCall},
		switching: null,
		callDialog: null,
		internals: {voice, channels: {getChannel: () => ({name: 'General'})}, guilds: {getGuild: () => ({name: 'Home'})}, routes: {dmChannel: (id) => `/channels/@me/${id}`}},
	};
	const source = read('page-06-switch.js') + read('page-12-call.js');
	const api = new Function('state', 'say', `${source}
		const switched = [], asked = [];
		switchTo = (...args) => switched.push(args);
		askLeaveCall = (call, leave) => asked.push({call, leave});
		return {openNotes, openRoute, currentCall, callPlace, switched, asked};`)(state, (fr, en) => en);
	return {state, ...api};
}
const account = {accountKey: 'https://b.example::7', user: {id: '7'}};

test('personal notes open the conversation that has the account\'s own id', () => {
	const {openNotes, switched} = page();
	openNotes(account);
	assert.equal(switched.length, 1);
	assert.equal(switched[0][0], account);
	assert.equal(switched[0][2], '/channels/@me/7');
});

test('no call: the switch happens at once', () => {
	const {openRoute, switched, asked} = page({voice: {connected: false, connecting: false, reconnecting: false}});
	openRoute(account, 't', '/r', '/r');
	assert.deepEqual([switched.length, asked.length], [1, 0]);
});

for (const status of ['connected', 'connecting', 'reconnecting']) {
	test(`call ${status}: nothing is switched until the user agrees`, () => {
		const {openRoute, switched, asked} = page({voice: {[status]: true, guildId: '1', channelId: '2'}});
		openRoute(account, 't', '/r', '/r');
		assert.deepEqual([switched.length, asked.length], [0, 1]);
		asked[0].leave();
		assert.equal(switched.length, 1);
	});
}

test('the question can be turned off', () => {
	const {openRoute, switched, asked} = page({voice: {connected: true}, confirmLeaveCall: false});
	openRoute(account, 't', '/r', '/r');
	assert.deepEqual([switched.length, asked.length], [1, 0]);
});

test('the call says where it takes place; unknown internals mean no call', () => {
	const inGuild = page({voice: {connected: true, guildId: '1', channelId: '2'}});
	assert.equal(inGuild.callPlace(inGuild.currentCall()), 'General, Home');
	const direct = page({voice: {connected: true, guildId: null, channelId: '2'}});
	assert.equal(direct.callPlace(direct.currentCall()), 'Private call');
	assert.equal(page().currentCall(), null);
});
