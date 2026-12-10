'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {DatabaseSync} = require('node:sqlite');
const {CacheSchemaError, orderGuilds, readAccountsFromDb} = require('../extension/cache.cjs');

function fixture() {
	const db = new DatabaseSync(':memory:');
	db.exec(`CREATE TABLE rows(account_key TEXT, entity TEXT, key TEXT, value TEXT, PRIMARY KEY(account_key, entity, key));
		CREATE TABLE summaries(account_key TEXT PRIMARY KEY, json TEXT, updated_at INTEGER);`);
	const summary = db.prepare('INSERT INTO summaries VALUES (?, ?, 0)');
	const row = db.prepare('INSERT INTO rows VALUES (?, ?, ?, ?)');
	const guild = (id, name, icon = null) => JSON.stringify({id, properties: {id, name, icon}});
	const a = 'https://a.example/api::1';
	const b = 'https://b.example/api::2';
	summary.run(a, JSON.stringify({instanceKey: 'https://a.example/api', state: 'foreground', user: {id: '1', username: 'alice', globalName: 'Alice', avatar: 'h1'}}));
	summary.run(b, JSON.stringify({instanceKey: 'https://b.example/api', state: 'ready', userId: '2', user: {username: 'bob'}}));
	row.run(a, 'guild', '10', guild('10', 'Zeta'));
	row.run(a, 'guild', '11', guild('11', 'Alpha', 'icon11'));
	row.run(a, 'guild', '12', guild('12', 'Shared'));
	row.run(a, 'user_settings', '@me', JSON.stringify({guild_folders: [{id: -1, guild_ids: ['12', '10']}]}));
	row.run(b, 'guild', '12', guild('12', 'Shared'));
	row.run(b, 'channel', '99', '{}');
	row.run(b, 'channel', '200', JSON.stringify({id: '200', type: 1, last_message_id: '900', recipients: [{id: '7', username: 'carol', global_name: 'Carol', avatar: 'h7'}]}));
	row.run(b, 'channel', '201', JSON.stringify({id: '201', type: 3, name: 'Team', last_message_id: '1000', recipients: ['8', '2']}));
	row.run(b, 'channel', '202', JSON.stringify({id: '202', type: 0, name: 'general'}));
	row.run(b, 'user', '8', JSON.stringify({id: '8', username: 'dave', avatar: null}));
	row.run(b, 'relationship', '8', JSON.stringify({id: '8', type: 3}));
	row.run(b, 'relationship', '9', JSON.stringify({id: '9', type: 4, user: {id: '9', username: 'erin'}}));
	row.run(b, 'relationship', '10', JSON.stringify({id: '10', type: 1}));
	row.run(b, 'user', '10', JSON.stringify({id: '10', username: 'frank', global_name: 'Frank'}));
	row.run(b, 'presence', '10', JSON.stringify({status: 'idle', guildIds: ['@me']}));
	row.run(b, 'relationship', '11', JSON.stringify({id: '11', type: 1, user: {id: '11', username: 'grace'}}));
	row.run('https://gone.example/api::3', 'guild', '50', guild('50', 'Orphan'));
	return db;
}

test('orderGuilds matches the app: unplaced guilds first (name order, reversed), then the folders', () => {
	const guilds = [{id: '1', name: 'b'}, {id: '2', name: 'a'}, {id: '3', name: 'c'}];
	assert.deepEqual(orderGuilds(guilds, [{guild_ids: ['3']}, {guild_ids: ['3', '404']}]).map((g) => g.id), ['1', '2', '3']);
	assert.deepEqual(orderGuilds(guilds, null).map((g) => g.id), ['3', '1', '2']);
});

test('readAccountsFromDb returns every account with its ordered guilds', () => {
	const accounts = readAccountsFromDb(fixture());
	assert.equal(accounts.length, 2);
	const [a, b] = accounts;
	assert.equal(a.foreground, true);
	assert.deepEqual(a.guilds.map((g) => g.name), ['Alpha', 'Shared', 'Zeta']);
	assert.equal(a.guilds[0].icon, 'icon11');
	assert.equal(b.foreground, false);
	assert.equal(b.user.id, '2');
	assert.deepEqual(b.guilds.map((g) => g.id), ['12']);
});

test('the same guild can belong to two accounts', () => {
	const accounts = readAccountsFromDb(fixture());
	assert.equal(accounts.filter((account) => account.guilds.some((g) => g.id === '12')).length, 2);
});

test('an unknown schema is reported, not guessed', () => {
	const db = new DatabaseSync(':memory:');
	db.exec('CREATE TABLE rows(a TEXT); CREATE TABLE summaries(account_key TEXT, json TEXT);');
	assert.throws(() => readAccountsFromDb(db), CacheSchemaError);
});

test('readAccountsFromDb returns the direct messages of each account, newest first', () => {
	const [a, b] = readAccountsFromDb(fixture());
	assert.deepEqual(a.dms, []);
	assert.deepEqual(b.dms.map((dm) => dm.channelId), ['201', '200']);
	assert.deepEqual(b.dms[1].recipients, [{id: '7', username: 'carol', globalName: 'Carol', avatar: 'h7'}]);
	// A group lists its members from the user rows, without the account itself.
	assert.deepEqual(b.dms[0].recipients.map((user) => user.username), ['dave']);
	assert.equal(b.dms[0].name, 'Team');
});

test('readAccountsFromDb returns the pending friend requests of each account', () => {
	const [a, b] = readAccountsFromDb(fixture());
	assert.deepEqual(a.requests, []);
	const byUser = Object.fromEntries(b.requests.map((request) => [request.userId, request]));
	assert.deepEqual(Object.keys(byUser).sort(), ['8', '9']);
	assert.equal(byUser['8'].direction, 'incoming');
	assert.equal(byUser['8'].user.username, 'dave');
	assert.equal(byUser['9'].direction, 'outgoing');
	assert.equal(byUser['9'].user.username, 'erin');
});

test('readAccountsFromDb returns the friends of each account with their presence', () => {
	const [, b] = readAccountsFromDb(fixture());
	assert.deepEqual(b.friends.map((friend) => [friend.user.username, friend.status]), [['frank', 'idle'], ['grace', 'offline']]);
});
