'use strict';
// fluxer-multiguild diagnostic. Prints counts and file states only, never
// account names, hosts, identifiers or message data.
// Run with Node >= 22.5 or with the Fluxer binary (ELECTRON_RUN_AS_NODE=1).

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SOURCES = {
	'fluxer_app/src/features/search/commands/QuickSwitcherCommands.tsx': ['switchToOtherAccount'],
	'fluxer_app/src/features/auth/state/Accounts.ts': ['default'],
	'fluxer_app/src/app/Routes.ts': ['Routes'],
};
const MARKER = 'fluxer-multiguild-shim-v1';
let failures = 0;
const ok = (text) => console.log(`  ok    ${text}`);
const bad = (text) => {
	failures++;
	console.log(`  FAIL  ${text}`);
};
const note = (text) => console.log(`  note  ${text}`);

function isShim(file) {
	try {
		return fs.statSync(file).size < 262144 && fs.readFileSync(file).includes(MARKER);
	} catch {
		return false;
	}
}

function checkInstall(dir) {
	console.log(`Fluxer install: ${dir}`);
	const resources = path.join(dir, 'resources');
	if (!fs.existsSync(path.join(resources, 'app.asar'))) return bad('resources/app.asar not found');
	if (isShim(path.join(resources, 'app.asar'))) ok('shim is in place');
	else return bad('shim is missing (run ./install.sh again)');
	if (fs.existsSync(path.join(resources, 'fluxer-multiguild', 'app.asar'))) ok('original app is kept');
	else bad('original app.asar is missing; reinstall the Fluxer package');
	if (fs.existsSync(path.join(resources, 'fluxer-multiguild', 'app.asar.unpacked'))) ok('link to app.asar.unpacked works');
	else bad('link to app.asar.unpacked is broken');
}

function checkModuleMap(file, label) {
	let map;
	try {
		map = JSON.parse(fs.readFileSync(file, 'utf8'));
	} catch {
		return bad(`${label}: module-map.json unreadable`);
	}
	const missing = [];
	for (const [source, names] of Object.entries(SOURCES)) {
		const entry = map.modules?.[source];
		if (!entry || entry.id == null) missing.push(source);
		else for (const name of names) if (name !== 'default' && !entry.exportMap?.[name]) missing.push(`${source}#${name}`);
	}
	if (typeof map.chunkLoadingGlobal !== 'string') missing.push('chunkLoadingGlobal');
	if (missing.length === 0) ok(`${label}: app internals found (build ${map.build?.version ?? '?'})`);
	else bad(`${label}: not found in this Fluxer build: ${missing.join(', ')} — guild sections stay visible but clicking is disabled`);
}

function checkProfile(dir) {
	console.log(`Fluxer profile: ${path.basename(dir)}`);
	try {
		const accounts = require('./cache.cjs').readAccounts(dir);
		const guilds = accounts.reduce((sum, account) => sum + account.guilds.length, 0);
		ok(`cache readable: ${accounts.length} account(s), ${guilds} guild(s) cached`);
		if (accounts.length < 2) note('fewer than 2 accounts: nothing extra to show yet');
	} catch (error) {
		bad(`cache unreadable: ${error?.message ?? error}`);
	}
	try {
		const state = JSON.parse(fs.readFileSync(path.join(dir, 'modules', 'state.json'), 'utf8'));
		const sha = state?.committed?.fluxer_renderer;
		const id = typeof sha === 'string' ? sha : sha?.sha256 ?? sha?.id;
		const file = id && path.join(dir, 'modules', 'store', 'fluxer_renderer', id, 'module-map.json');
		if (file && fs.existsSync(file)) checkModuleMap(file, 'interface recorded in the profile');
		else note('no downloaded interface found; the bundled one is used');
	} catch {
		note('no downloaded interface found; the bundled one is used');
	}
}

const installs = process.argv.slice(2);
for (const dir of installs) {
	checkInstall(dir);
	const bundled = path.join(dir, 'resources', 'app.asar.unpacked', 'dist', 'renderer', 'module-map.json');
	if (fs.existsSync(bundled)) checkModuleMap(bundled, 'bundled interface');
}

console.log('Plugin files');
const dataHome = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
for (const file of ['main.cjs', 'cache.cjs', 'renderer.js', 'style.css']) {
	if (fs.existsSync(path.join(dataHome, 'fluxer-multiguild', file))) ok(file);
	else bad(`${file} is missing from the plugin directory`);
}

const configHome = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
let profiles = [];
try {
	profiles = fs
		.readdirSync(configHome)
		.filter((name) => /^fluxer/i.test(name))
		.map((name) => path.join(configHome, name))
		.filter((dir) => fs.existsSync(path.join(dir, 'account-engine-cache.sqlite3')));
} catch {}
if (profiles.length === 0) note('no Fluxer profile with an account cache found (start Fluxer once and sign in)');
for (const dir of profiles) checkProfile(dir);

const stateHome = process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state');
try {
	for (const name of fs.readdirSync(path.join(stateHome, 'fluxer-multiguild'))) {
		const lines = fs.readFileSync(path.join(stateHome, 'fluxer-multiguild', name), 'utf8').trim().split('\n');
		console.log(`Last log line (${name}): ${lines[lines.length - 1]}`);
	}
} catch {}

console.log(failures === 0 ? 'Result: everything looks fine.' : `Result: ${failures} problem(s) found.`);
process.exit(failures === 0 ? 0 : 1);
