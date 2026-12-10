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
