'use strict';
// fluxer-multiguild diagnostic. Gives counts and file states only, never
// account names, hosts, identifiers or message data. Used by the extension's
// settings page and by the Fluxing doctor script.

const fs = require('node:fs');
const path = require('node:path');

const SOURCES = {
	'fluxer_app/src/features/search/commands/QuickSwitcherCommands.tsx': ['switchToOtherAccount'],
	'fluxer_app/src/features/auth/state/Accounts.ts': ['default'],
	'fluxer_app/src/app/Routes.ts': ['Routes'],
};

function checkModuleMap(file, label) {
	let map;
	try {
		map = JSON.parse(fs.readFileSync(file, 'utf8'));
	} catch {
		return {status: 'fail', text: `${label}: module-map.json unreadable`};
	}
	const missing = [];
	for (const [source, names] of Object.entries(SOURCES)) {
		const entry = map.modules?.[source];
		if (!entry || entry.id == null) missing.push(source);
		else for (const name of names) if (name !== 'default' && !entry.exportMap?.[name]) missing.push(`${source}#${name}`);
	}
	if (typeof map.chunkLoadingGlobal !== 'string') missing.push('chunkLoadingGlobal');
	if (missing.length === 0) return {status: 'ok', text: `${label}: app internals found (build ${map.build?.version ?? '?'})`};
	return {status: 'fail', text: `${label}: not found in this Fluxer build: ${missing.join(', ')} — groups stay visible but clicking is disabled`};
}

/** Checks one Fluxer profile directory. Returns [{status: 'ok' | 'fail' | 'note', text}]. */
function diagnose(profileDir) {
	const results = [];
	try {
		const accounts = require('./cache.cjs').readAccounts(profileDir);
		const guilds = accounts.reduce((sum, account) => sum + account.guilds.length, 0);
		const count = (name) => accounts.reduce((sum, account) => sum + (account[name]?.length ?? 0), 0);
		results.push({status: 'ok', text: `cache readable: ${accounts.length} account(s), ${guilds} guild(s), ${count('dms')} direct message(s), ${count('friends')} friend(s), ${count('requests')} pending request(s)`});
		if (accounts.length < 2) results.push({status: 'note', text: 'fewer than 2 accounts: nothing extra to show yet'});
	} catch (error) {
		results.push({status: 'fail', text: `cache unreadable: ${error?.message ?? error}`});
	}
	try {
		const state = JSON.parse(fs.readFileSync(path.join(profileDir, 'modules', 'state.json'), 'utf8'));
		const sha = state?.committed?.fluxer_renderer;
		const id = typeof sha === 'string' ? sha : sha?.sha256 ?? sha?.id;
		const file = id && path.join(profileDir, 'modules', 'store', 'fluxer_renderer', id, 'module-map.json');
		if (file && fs.existsSync(file)) results.push(checkModuleMap(file, 'interface recorded in the profile'));
		else results.push({status: 'note', text: 'no downloaded interface found; the bundled one is used'});
	} catch {
		results.push({status: 'note', text: 'no downloaded interface found; the bundled one is used'});
	}
	return results;
}

module.exports = {checkModuleMap, diagnose};
