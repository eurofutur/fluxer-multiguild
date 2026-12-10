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

const DM_TYPES = [1, 3];
const DMS_PER_ACCOUNT = 100;
const RECIPIENTS_PER_DM = 10;

function text(value) {
	return typeof value === 'string' && value.length > 0 ? value : null;
}

/** A user as the extension needs it, from an embedded user object or a cached user row. */
function cleanUser(value) {
	const id = value?.id == null ? null : String(value.id);
	if (!id) return null;
	return {id, username: text(value.username), globalName: text(value.global_name ?? value.globalName), avatar: text(value.avatar)};
}

/**
 * The direct messages (one person or a group) of every account, newest first:
 * {channelId, type, name, icon, lastMessageId, recipients}. Read from the
 * channel rows of the cache; recipients given as ids are looked up in its user rows.
 */
function readDirectMessages(db, accounts) {
	const rows = db
		.prepare(`SELECT account_key, key, value FROM rows WHERE entity = 'channel' AND json_extract(value, '$.type') IN (${DM_TYPES.join(', ')})`)
		.all();
	const userRow = db.prepare(`SELECT value FROM rows WHERE account_key = ? AND entity = 'user' AND key = ?`);
	for (const row of rows) {
		const account = accounts.get(row.account_key);
		const channel = parseJson(row.value, null);
		if (!account || !channel) continue;
		const recipients = [];
		for (const entry of Array.isArray(channel.recipients) ? channel.recipients.slice(0, RECIPIENTS_PER_DM) : []) {
			let user = typeof entry === 'object' ? cleanUser(entry) : null;
			if (!user && (typeof entry === 'string' || typeof entry === 'number')) {
				const cached = userRow.get(row.account_key, String(entry));
				user = cleanUser(parseJson(cached?.value ?? 'null', null)) ?? {id: String(entry), username: null, globalName: null, avatar: null};
			}
			if (user && user.id !== account.user.id) recipients.push(user);
		}
		account.dms.push({
			channelId: String(channel.id ?? row.key),
			type: channel.type,
			name: text(channel.name),
			icon: text(channel.icon),
			lastMessageId: channel.last_message_id == null ? null : String(channel.last_message_id),
			recipients,
		});
	}
	const newest = (a, b) => {
		const x = a.lastMessageId ?? '';
		const y = b.lastMessageId ?? '';
		if (x.length !== y.length) return y.length - x.length;
		return x < y ? 1 : x > y ? -1 : 0;
	};
	for (const account of accounts.values()) account.dms = account.dms.sort(newest).slice(0, DMS_PER_ACCOUNT);
}

const REQUEST_TYPES = {3: 'incoming', 4: 'outgoing'};

/** The pending friend requests of every account: {userId, direction, user}. */
function readFriendRequests(db, accounts) {
	const rows = db
		.prepare(`SELECT account_key, key, value FROM rows WHERE entity = 'relationship' AND json_extract(value, '$.type') IN (3, 4)`)
		.all();
	const userRow = db.prepare(`SELECT value FROM rows WHERE account_key = ? AND entity = 'user' AND key = ?`);
	for (const row of rows) {
		const account = accounts.get(row.account_key);
		const relationship = parseJson(row.value, null);
		const direction = REQUEST_TYPES[relationship?.type];
		if (!account || !direction) continue;
		const userId = String(relationship.id ?? row.key);
		const embedded = typeof relationship.user === 'object' ? cleanUser(relationship.user) : null;
		const user = embedded ?? cleanUser(parseJson(userRow.get(row.account_key, userId)?.value ?? 'null', null)) ?? {id: userId, username: null, globalName: null, avatar: null};
		account.requests.push({userId, direction, user});
	}
}

const STATUSES = new Set(['online', 'idle', 'dnd', 'offline', 'invisible']);

/**
 * The friends of every account: {userId, user, status}. The status comes from
 * the presence rows the engine keeps for them; without a row it is "offline".
 */
function readFriends(db, accounts) {
	const rows = db.prepare(`SELECT account_key, key, value FROM rows WHERE entity = 'relationship' AND json_extract(value, '$.type') = 1`).all();
	const userRow = db.prepare(`SELECT value FROM rows WHERE account_key = ? AND entity = 'user' AND key = ?`);
	const presenceRow = db.prepare(`SELECT json_extract(value, '$.status') AS status FROM rows WHERE account_key = ? AND entity = 'presence' AND key = ?`);
	for (const row of rows) {
		const account = accounts.get(row.account_key);
		const relationship = parseJson(row.value, null);
		if (!account || !relationship) continue;
		const userId = String(relationship.id ?? row.key);
		const embedded = typeof relationship.user === 'object' ? cleanUser(relationship.user) : null;
		const user = embedded ?? cleanUser(parseJson(userRow.get(row.account_key, userId)?.value ?? 'null', null)) ?? {id: userId, username: null, globalName: null, avatar: null};
		const status = presenceRow.get(row.account_key, userId)?.status;
		account.friends.push({userId, user, status: STATUSES.has(status) ? status : 'offline'});
	}
	for (const account of accounts.values()) account.friends.sort((a, b) => (a.user.globalName || a.user.username || '').localeCompare(b.user.globalName || b.user.username || ''));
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
			dms: [],
			requests: [],
			friends: [],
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
	readDirectMessages(db, accounts);
	readFriendRequests(db, accounts);
	readFriends(db, accounts);
	const result = [];
	for (const account of accounts.values()) {
		result.push({
			accountKey: account.accountKey,
			instanceKey: account.instanceKey,
			foreground: account.foreground,
			user: account.user,
			guilds: orderGuilds(account.guilds, account.folders),
			dms: account.dms,
			requests: account.requests,
			friends: account.friends,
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
