'use strict';
// Reads the Fluxer desktop "account engine" cache (SQLite) in read-only mode and
// returns, for every signed-in account, its ordered guild list.
// It never reads tokens: the cache file holds none, and the account store
// (desktop-app-store.sqlite3) is never opened.

const CACHE_FILE = 'account-engine-cache.sqlite3';

class CacheSchemaError extends Error {}

/**
 * Orders guilds exactly as the Fluxer app does in its own guild column:
 * the guilds placed in folders follow the folder order; the guilds that are in
 * no folder come first, sorted by name and then reversed.
 */
function orderGuilds(guilds, folders) {
	const byId = new Map(guilds.map((guild) => [guild.id, guild]));
	const ordered = [];
	const seen = new Set();
	for (const folder of Array.isArray(folders) ? folders : []) {
		for (const id of Array.isArray(folder?.guild_ids) ? folder.guild_ids : []) {
			const key = String(id);
			const guild = byId.get(key);
			if (guild && !seen.has(key)) {
				seen.add(key);
				ordered.push(guild);
			}
		}
	}
	const rest = guilds.filter((guild) => !seen.has(guild.id));
	rest.sort((a, b) => a.name.localeCompare(b.name));
	rest.reverse();
	return rest.concat(ordered);
}

function parseJson(text, fallback) {
	try {
		return JSON.parse(text);
	} catch {
		return fallback;
	}
}

function assertSchema(db) {
	const columns = (table) => db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name);
	const rows = columns('rows');
	const summaries = columns('summaries');
	for (const name of ['account_key', 'entity', 'key', 'value']) {
		if (!rows.includes(name)) throw new CacheSchemaError(`rows.${name} is missing`);
	}
	for (const name of ['account_key', 'json']) {
		if (!summaries.includes(name)) throw new CacheSchemaError(`summaries.${name} is missing`);
	}
}

/** Builds the account list from an open database handle (node:sqlite DatabaseSync). */
function readAccountsFromDb(db) {
	assertSchema(db);
	const accounts = new Map();
	for (const row of db.prepare('SELECT account_key, json FROM summaries').all()) {
		const summary = parseJson(row.json, null);
		if (!summary) continue;
		const user = summary.user ?? {};
		accounts.set(row.account_key, {
			accountKey: row.account_key,
			instanceKey: typeof summary.instanceKey === 'string' ? summary.instanceKey : null,
			foreground: summary.state === 'foreground',
			user: {
				id: user.id ?? summary.userId ?? null,
				username: user.username ?? null,
				globalName: user.globalName ?? null,
				avatar: user.avatar ?? null,
			},
			guilds: [],
			folders: [],
		});
	}
	const guildRows = db
		.prepare(
			`SELECT account_key, key,
				json_extract(value, '$.properties.name') AS name,
				json_extract(value, '$.properties.icon') AS icon
			FROM rows WHERE entity = 'guild'`,
		)
		.all();
	for (const row of guildRows) {
		const account = accounts.get(row.account_key);
		if (!account || typeof row.name !== 'string') continue;
		account.guilds.push({id: String(row.key), name: row.name, icon: typeof row.icon === 'string' ? row.icon : null});
	}
	const settingsRows = db
		.prepare(
			`SELECT account_key, json_extract(value, '$.guild_folders') AS folders
			FROM rows WHERE entity = 'user_settings'`,
		)
		.all();
	for (const row of settingsRows) {
		const account = accounts.get(row.account_key);
		if (account) account.folders = parseJson(row.folders ?? '[]', []);
	}
	const result = [];
	for (const account of accounts.values()) {
		result.push({
			accountKey: account.accountKey,
			instanceKey: account.instanceKey,
			foreground: account.foreground,
			user: account.user,
			guilds: orderGuilds(account.guilds, account.folders),
		});
	}
	result.sort((a, b) => a.accountKey.localeCompare(b.accountKey));
	return result;
}

/** Opens the cache read-only, reads the accounts, closes it. */
function readAccounts(userDataDir) {
	const path = require('node:path');
	const {DatabaseSync} = require('node:sqlite');
	const db = new DatabaseSync(path.join(userDataDir, CACHE_FILE), {readOnly: true});
	try {
		return readAccountsFromDb(db);
	} finally {
		db.close();
	}
}

module.exports = {CACHE_FILE, CacheSchemaError, orderGuilds, readAccounts, readAccountsFromDb};
