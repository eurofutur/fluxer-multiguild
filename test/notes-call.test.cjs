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

/** renderNotes on a small stand-in for the app's list: friends, the app's notes (or not), the messages. */
function notesList({nativeNotes = true} = {}) {
	const list = {children: [], moves: 0};
	const node = (name, ours = false) => ({
		name,
		ours,
		parentElement: null,
		dataset: {},
		get index() {
			return list.children.indexOf(this);
		},
		get previousElementSibling() {
			return list.children[this.index - 1] ?? null;
		},
		get nextElementSibling() {
			return list.children[this.index + 1] ?? null;
		},
		remove() {
			if (this.index >= 0) list.children.splice(this.index, 1);
			this.parentElement = null;
		},
		put(row, offset) {
			list.moves += 1;
			row.remove();
			list.children.splice(this.index + offset, 0, row);
			row.parentElement = list;
		},
		before(row) {
			this.put(row, 0);
		},
		after(row) {
			this.put(row, 1);
		},
		querySelector: () => null,
	});
	const friends = node('friends');
	const notes = node('native');
	list.children = [friends, ...(nativeNotes ? [notes] : []), node('messages')];
	for (const child of list.children) child.parentElement = list;
	list.querySelector = (selector) => (selector.includes('content--2') ? (nativeNotes ? notes : null) : friends);
	list.querySelectorAll = () => list.children.filter((child) => child.ours);

	const state = {accounts: ['c', 'a', 'b'].map((key) => ({accountKey: key, user: {avatar: null}})), options: {showNotes: true}, internals: null};
	const page = {active: 'a', order: ['a', 'b', 'c']};
	const made = new Map();
	const reuse = (key) => {
		if (!made.has(key)) made.set(key, node(key.split('\n')[1], true));
		return made.get(key);
	};
	const names = ['state', 'document', 'say', 'activeAccountKey', 'accountOrder', 'isHidden', 'mediaEndpoint', 'accountLabel', 'reuse'];
	const renderNotes = new Function(...names, `${read('page-02-dm-list.js')}\nreturn renderNotes;`)(state, {querySelector: () => list}, (fr, en) => en, () => page.active, () => page.order, () => false, () => '', (account) => account.accountKey, reuse);

	return {
		page,
		state,
		list,
		/** The rows after drawing with this active account; the app's notes row counts as that account's. */
		draw(active) {
			page.active = active;
			renderNotes();
			return list.children.map((child) => (child === notes ? active : child.name)).join(' ');
		},
	};
}

test('personal notes keep their place whichever account is active', () => {
	const {draw, list} = notesList();
	for (const active of ['a', 'b', 'c', 'a', 'c', 'b']) assert.equal(draw(active), 'friends a b c messages');

	// Nothing to move: nothing is touched (each change would draw again).
	list.moves = 0;
	draw('b');
	assert.equal(list.moves, 0);
});

test('personal notes follow the order of the accounts, and go away with the option', () => {
	const {draw, page, state} = notesList();
	draw('b');
	page.order = ['c', 'b', 'a'];
	assert.equal(draw('b'), 'friends c b a messages');
	state.options.showNotes = false;
	assert.equal(draw('b'), 'friends b messages');
});

test('without the app\'s own notes, the others go under the friends item', () => {
	const {draw} = notesList({nativeNotes: false});
	assert.equal(draw('b'), 'friends a c messages');
});
