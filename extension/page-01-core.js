// fluxer-multiguild, page side. A Fluxing extension; unofficial, not affiliated
// with Fluxer. Runs in the app page, inside a function that receives `fluxing`
// (the extension API of the Fluxing loader). Draws one framed section per
// signed-in account in the guild column. It only reads; the single action it
// triggers is the app's own "switch to another account and open this route".

if (window.__fluxerMultiguild) return;

const LIST_SELECTOR = '[data-flx="app.guilds-layout.guild-list.guild-list-content"]';
const BOTTOM_ROW_SELECTOR = '[data-flx^="app.sidebar-nav.discovery-button"], [data-flx^="app.sidebar-nav.add-guild-button"]';
const NATIVE_GUILD_ROW_SELECTOR = '[data-guild-id], [data-flx*="guild-folder-item"]';
const INTERNALS_DELAY_MS = 2000;
const ORDER_SETTLE_MS = 1500;
const SWITCH_TIMEOUT_MS = 8000;
const BAR_SETTLE_MS = 700;
const FADE_MS = 125;
const LOADER_STRETCH = 2.2;
const LOAD_QUIET_MS = 200;
const LOAD_TIMEOUT_MS = 4000;
const CONTENT_SELECTOR = '[data-flx="app.guilds-layout.content-container"]';
const NOTICE_BAR_SELECTOR = '[data-flx="app.guilds-layout.nagbar-stack"]';
const DIVIDER_ROW_SELECTOR = '[data-flx*="guild-list-divider"]';
const NATIVE_DM_ROW_SELECTOR = '[data-flx*="dm-list-animated-row"], [data-flx^="app.guild-list-dm-animation"]';
const say = fluxing.say;
const SOURCES = {
	commands: 'fluxer_app/src/features/search/commands/QuickSwitcherCommands.tsx',
	accounts: 'fluxer_app/src/features/auth/state/Accounts.ts',
	routes: 'fluxer_app/src/app/Routes.ts',
	voice: 'fluxer_app/src/features/voice/engine/VoiceRuntime.ts',
	channels: 'fluxer_app/src/features/channel/state/Channels.ts',
	guilds: 'fluxer_app/src/features/guild/state/Guilds.ts',
};

const state = {
	accounts: [],
	accountsError: null,
	activity: new Map(),
	dms: [],
	hidden: [],
	options: {showDmStack: true, mergeDmList: true, showNotes: true, confirmLeaveCall: true, showBadges: true, showHeaderAccount: true},
	friendsFilter: null,
	menu: null,
	dropBar: null,
	dropAt: null,
	internals: null,
	internalsError: null,
	internalsRequested: false,
	switching: null,
	dragKey: null,
	order: [],
	settingsLoaded: false,
	skipInternals: false,
	listSeenAt: null,
	scheduled: false,
	scheduledOthers: false,
	known: new Map(),
	nativeOrder: new Map(),
	orderCandidate: null,
	switchMs: 1200,
	switchStartedAt: 0,
	loader: null,
	splash: null,
	callDialog: null,
	elements: new Map(),
	frame: null,
};

// --- App internals, resolved by source path through the app's own module map ---

// IMPORTANT: never ask the module loader for a module before the app has
// finished booting. Doing so runs the module before its dependencies exist,
// leaves a broken copy in the loader cache and prevents the app from starting.
// So this only runs once the guild column is on screen, and only once.
async function loadInternals() {
	const map = await (await fetch('/module-map.json')).json();
	let require = null;
	globalThis[map.chunkLoadingGlobal].push([[Symbol('fluxer-multiguild')], {}, (r) => (require = r)]);
	if (typeof require !== 'function') throw new Error('module loader not found');
	const load = async (source) => {
		const entry = map.modules[source];
		if (!entry || entry.id == null) throw new Error(`module not found: ${source}`);
		if (Array.isArray(entry.chunkIds)) await Promise.all(entry.chunkIds.map((chunk) => require.e(chunk)));
		if (!require.m || !(entry.id in require.m)) throw new Error(`module not loaded: ${source}`);
		const exports = require(entry.id);
		return (name) => exports[entry.exportMap?.[name] ?? name];
	};
	const [commands, accounts, routes] = await Promise.all([
		load(SOURCES.commands),
		load(SOURCES.accounts),
		load(SOURCES.routes),
	]);
	// The call: without these, everything else still works.
	const optional = (source) =>
		load(source)
			.then((get) => get('default') ?? null)
			.catch(() => null);
	const [voice, channels, guilds] = await Promise.all([optional(SOURCES.voice), optional(SOURCES.channels), optional(SOURCES.guilds)]);
	const internals = {
		voice,
		channels,
		guilds,
		switchToOtherAccount: commands('switchToOtherAccount'),
		accounts: accounts('default'),
		routes: routes('Routes'),
	};
	if (typeof internals.switchToOtherAccount !== 'function') throw new Error('switchToOtherAccount not found');
	if (typeof internals.routes?.guildChannel !== 'function') throw new Error('Routes.guildChannel not found');
	if (typeof internals.routes?.dmChannel !== 'function') throw new Error('Routes.dmChannel not found');
	return internals;
}

function activeAccountKey() {
	try {
		const key = state.internals?.accounts?.currentAccountKey;
		if (typeof key === 'string') return key;
	} catch {}
	return state.accounts.find((account) => account.foreground)?.accountKey ?? null;
}

// The app page has no web storage (no localStorage, no IndexedDB). The order of
// the groups, the hidden accounts and the options are kept by Fluxing, in a small file in the Fluxer profile.

function saveOrder(order) {
	state.order = order;
	saveSettings();
}

function saveSettings() {
	fluxing.settings.write({order: state.order, hidden: state.hidden, options: state.options}).catch((error) => console.warn('[fluxer-multiguild] save failed', error));
}

function isHidden(accountKey) {
	return state.hidden.includes(accountKey);
}

function setHidden(accountKey, hidden) {
	state.hidden = state.hidden.filter((key) => key !== accountKey);
	if (hidden) state.hidden.push(accountKey);
	saveSettings();
	schedule();
}

/** The user's own order first (set by dragging a group), then the app's account order. */
function accountOrder() {
	const saved = state.order;
	return saved.concat(appAccountOrder().filter((key) => !saved.includes(key)));
}

/** Remembers the position of every known account, so that groups never move on their own. */
function freezeOrder(order) {
	const saved = state.order;
	const known = order.filter((key) => state.accounts.some((account) => account.accountKey === key));
	if (known.every((key) => saved.includes(key))) return;
	saveOrder(saved.concat(known.filter((key) => !saved.includes(key))));
}

function moveAccount(dragKey, targetKey, after) {
	if (dragKey === targetKey) return;
	const order = accountOrder();
	for (const account of state.accounts) if (!order.includes(account.accountKey)) order.push(account.accountKey);
	const next = order.filter((key) => key !== dragKey);
	const index = next.indexOf(targetKey);
	if (index < 0) return;
	next.splice(after ? index + 1 : index, 0, dragKey);
	saveOrder(next);
	schedule();
}

function appAccountOrder() {
	try {
		const ordered = state.internals?.accounts?.orderedAccounts;
		if (Array.isArray(ordered)) {
			const keys = ordered.map((account) => account?.storageKey ?? account?.accountKey).filter((key) => typeof key === 'string');
			if (keys.length > 0) return keys;
		}
	} catch {}
	return state.accounts.map((account) => account.accountKey);
}

function mediaEndpoint(accountKey) {
	try {
		const endpoint = state.internals?.accounts?.getAccount(accountKey)?.instance?.mediaEndpoint;
		return typeof endpoint === 'string' && endpoint ? endpoint.replace(/\/+$/, '') : null;
	} catch {
		return null;
	}
}

const hosts = new Map();
/** The instance name as the app shows it (its web address), or else the address in the account key. */
function instanceHost(accountKey) {
	let web = null;
	try {
		web = state.internals?.accounts?.getAccount(accountKey)?.instance?.webAppEndpoint ?? null;
	} catch {}
	const key = `${accountKey}\n${web}`;
	let host = hosts.get(key);
	if (host === undefined) {
		host = '';
		for (const address of [web, accountKey.split('::')[0]]) {
			try {
				if (typeof address === 'string' && address) {
					host = new URL(address).host;
					break;
				}
			} catch {}
		}
		hosts.set(key, host);
	}
	return host;
}

function mediaUrl(accountKey, kind, id, hash, size) {
	const endpoint = mediaEndpoint(accountKey);
	if (!endpoint || !id || !hash) return null;
	return `${endpoint}/${kind}/${encodeURIComponent(id)}/${encodeURIComponent(String(hash).replace(/^a_/, ''))}.webp?size=${size}`;
}

// --- Unread and mention counts of the other accounts, per guild ---

async function refreshActivity() {
	const engine = window.electron?.accountEngine;
	if (!engine?.request) return;
	const keys = state.accounts.map((account) => account.accountKey);
	if (keys.length === 0) return;
	try {
		const result = await engine.request('getActivity', {accountKeys: keys, channelLimit: 200, mentionLimit: 0});
		const next = new Map();
		const dms = [];
		const entries = Array.isArray(result) ? result : (result?.accounts ?? []);
		for (const entry of entries) {
			for (const channel of entry?.channels ?? []) {
				if (!channel?.channelId) continue;
				if (!channel.guildId) {
					// A direct message (one person or a group) with something new in it.
					const mentions = Number(channel.mentionCount) || 0;
					if (mentions > 0 || channel.unread) {
						dms.push({
							accountKey: entry.accountKey,
							channelId: String(channel.channelId),
							name: typeof channel.name === 'string' ? channel.name : null,
							recipients: Array.isArray(channel.recipients) ? channel.recipients : [],
							mentions,
							lastMessageId: typeof channel.lastMessageId === 'string' ? channel.lastMessageId : null,
						});
					}
					continue;
				}
				const key = `${entry.accountKey}\n${channel.guildId}`;
				const current = next.get(key) ?? {mentions: 0, unread: false};
				current.mentions += Number(channel.mentionCount) || 0;
				current.unread = current.unread || Boolean(channel.unread);
				next.set(key, current);
			}
		}
		state.activity = next;
		state.dms = dms.sort(newestFirst);
		schedule();
	} catch {}
}

/** The app's own order: what mentions you first, then the newest message first. */
function newestFirst(a, b) {
	if (a.mentions > 0 !== b.mentions > 0) return a.mentions > 0 ? -1 : 1;
	return compareIds(b.lastMessageId, a.lastMessageId);
}

/** Compares two ids (numbers written in decimal, too large for a JavaScript number). */
function compareIds(a, b) {
	if (a === b) return 0;
	if (a == null) return -1;
	if (b == null) return 1;
	if (a.length !== b.length) return a.length - b.length;
	return a < b ? -1 : 1;
}
