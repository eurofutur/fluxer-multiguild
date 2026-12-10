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
};

const state = {
	accounts: [],
	activity: new Map(),
	dms: [],
	hidden: [],
	options: {showDmStack: true, mergeDmList: true, showBadges: true, showHeaderAccount: true},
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
	const internals = {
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
// the groups, the hidden accounts and the options are kept by the main-process
// side of the extension, in a small file in the Fluxer profile.

function saveOrder(order) {
	state.order = order;
	saveSettings();
}

function saveSettings() {
	fluxing.request('save', {order: state.order, hidden: state.hidden, options: state.options}).catch((error) => console.warn('[fluxer-multiguild] save failed', error));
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

// --- Direct messages of the other accounts in the app's own direct message list ---
// The app's list is a flex column. The extension adds its rows to it and sets
// the CSS "order" of every row, the app's included, so that all the direct
// messages are sorted by their last message. The app's rows are never moved.

const DM_LIST_SELECTOR = '[data-flx="channel.direct-message.dm-list.dm-channel-list"]';
const TITLEBAR_SELECTOR = '[data-flx="app.native-titlebar.left"]';

/** The hash that the app appends to the classes of one of its style modules, found in its style sheets. */
function styleHash(pattern) {
	for (const sheet of document.styleSheets) {
		let rules = [];
		try {
			rules = sheet.cssRules;
		} catch {}
		for (const rule of rules) {
			const match = pattern.exec(rule.selectorText ?? '');
			if (match) return match[1];
		}
	}
	return null;
}

let dmClassHash;
/** The app's class for a part of a direct message row, e.g. "dmItemName". */
function dmClass(name) {
	if (dmClassHash === undefined) dmClassHash = styleHash(/DirectMessageList\\?\.module__dmItem___([A-Za-z0-9]+)/);
	return dmClassHash ? `DirectMessageList.module__${name}___${dmClassHash}` : '';
}

/** The last message id of one of the app's rows, read from the app's own data for that row. */
function nativeDmInfo(node) {
	try {
		const key = Object.keys(node).find((name) => name.startsWith('__reactFiber'));
		let fiber = key ? node[key] : null;
		for (let depth = 0; fiber && depth < 8; depth += 1, fiber = fiber.return) {
			const channel = fiber.memoizedProps?.channel;
			if (channel && typeof channel.id === 'string') {
				return {known: true, pinned: Boolean(channel.isPinned), lastMessageId: typeof channel.lastMessageId === 'string' ? channel.lastMessageId : null};
			}
		}
	} catch {}
	return {known: false, pinned: false, lastMessageId: null};
}

function dmRow(account, dm, mentions) {
	const row = document.createElement('div');
	row.className = `${dmClass('dmItem')} fmg-dm-row`;
	if (mentions != null) row.classList.add(dmClass('dmItemUnread') || 'fmg-dm-unread');
	row.dataset.fmgAccount = account.accountKey;
	row.dataset.fmgKey = dmKey(dm);
	const name = dmName(dm);
	row.title = `${name} — ${accountLabel(account)}`;
	activate(row, () => openDm(account, dm));
	const content = document.createElement('div');
	content.className = dmClass('dmItemContent') || 'fmg-dm-content';
	const avatar = document.createElement('div');
	avatar.className = `${dmClass('dmItemAvatarWrapper')} fmg-dm-avatar`;
	const person = dm.recipients.find((user) => user?.avatar) ?? dm.recipients[0];
	const picture = dm.icon
		? mediaUrl(account.accountKey, 'icons', dm.channelId, dm.icon, 64)
		: person
			? mediaUrl(account.accountKey, 'avatars', person.id, person.avatar, 64)
			: null;
	avatar.append(image(picture, acronym(name).slice(0, 2)), accountMark(account));
	const info = document.createElement('div');
	info.className = dmClass('dmItemInfo') || 'fmg-dm-info';
	const title = document.createElement('span');
	title.className = dmClass('dmItemName') || 'fmg-dm-name';
	const text = document.createElement('span');
	text.className = dmClass('dmItemNameText');
	text.textContent = name;
	title.append(text);
	const sub = document.createElement('span');
	sub.className = dmClass('dmItemSubtext') || 'fmg-dm-subtext';
	sub.textContent = accountLabel(account);
	info.append(title, sub);
	content.append(avatar, info);
	if (mentions != null) {
		const mark = document.createElement('span');
		mark.className = 'fmg-dm-unread-mark';
		content.prepend(mark);
		if (mentions > 0 && state.options.showBadges) {
			const badge = document.createElement('span');
			badge.className = 'fmg-badge fmg-dm-badge';
			badge.textContent = mentions > 99 ? '99+' : String(mentions);
			content.append(badge);
		}
	}
	row.append(content);
	return row;
}

function renderDmList() {
	const list = document.querySelector(DM_LIST_SELECTOR);
	if (!list) return;
	const active = activeAccountKey();
	const unread = new Map(state.dms.map((dm) => [dmKey(dm), dm.mentions]));
	const ours = [];
	if (state.options.mergeDmList) {
		for (const account of state.accounts) {
			if (account.accountKey === active || isHidden(account.accountKey)) continue;
			for (const dm of account.dms ?? []) {
				const key = dmKey({...dm, accountKey: account.accountKey});
				const mentions = unread.get(key);
				const signature = JSON.stringify([Boolean(state.internals), mediaEndpoint(account.accountKey), account.user.avatar, dm, mentions ?? null, state.options.showBadges]);
				const node = reuse(`dmrow\n${key}`, signature, () => dmRow(account, {...dm, accountKey: account.accountKey}, mentions));
				ours.push({node, lastMessageId: dm.lastMessageId});
			}
		}
	}
	const natives = Array.from(list.children)
		.filter((node) => !node.classList.contains('fmg-dm-row'))
		.map((node) => ({node, ...nativeDmInfo(node)}));
	// Merge: the app's rows keep their order (pinned first); each row of the
	// extension goes before the first app row that is older than it.
	ours.sort((a, b) => compareIds(b.lastMessageId, a.lastMessageId));
	const merged = [];
	let next = 0;
	for (const native of natives) {
		if (native.known && !native.pinned) {
			while (next < ours.length && compareIds(ours[next].lastMessageId, native.lastMessageId) > 0) merged.push(ours[next++]);
		}
		merged.push(native);
	}
	while (next < ours.length) merged.push(ours[next++]);
	const wanted = new Set(ours.map((entry) => entry.node));
	for (const node of Array.from(list.children)) {
		if (node.classList.contains('fmg-dm-row') && !wanted.has(node)) node.remove();
	}
	merged.forEach((entry, index) => {
		const order = ours.length > 0 ? String(index) : '';
		if (entry.node.style.order !== order) entry.node.style.order = order;
		if (wanted.has(entry.node) && entry.node.parentElement !== list) list.append(entry.node);
	});
}

// --- The active account in the window title bar, next to "Fluxer" ---

function renderHeaderAccount() {
	const bar = document.querySelector(TITLEBAR_SELECTOR);
	const old = document.querySelector('.fmg-header-account');
	const account = state.accounts.find((item) => item.accountKey === activeAccountKey());
	if (!bar || !account || !state.options.showHeaderAccount || state.accounts.length < 2) {
		old?.remove();
		return;
	}
	// The title bar already names the instance ("Fluxer", or a self-hosted name).
	const text = `@${account.user.username || accountName(account)}`;
	// After the instance name ("Fluxer" or the self-hosted name), which the app redraws now and then.
	if (old && old.parentElement === bar && old.textContent === text) {
		if (bar.lastElementChild !== old) bar.append(old);
		return;
	}
	old?.remove();
	const label = document.createElement('span');
	label.className = 'fmg-header-account';
	label.textContent = text;
	bar.append(label);
}

// --- "Add friend": which account the request is sent from ---

const ADD_FRIEND_TITLE_SELECTOR = '[data-flx="channel.direct-message.add-friend-view.title"]';

function renderAddFriendAccount() {
	const title = document.querySelector(ADD_FRIEND_TITLE_SELECTOR);
	const old = document.querySelector('.fmg-as');
	const account = state.accounts.find((item) => item.accountKey === activeAccountKey());
	if (!title || !account || state.accounts.length < 2) {
		old?.remove();
		return;
	}
	const handle = `@${account.user.username || accountName(account)}`;
	if (old && old.parentElement === title && old.dataset.fmgAccount === account.accountKey) return;
	old?.remove();
	const label = document.createElement('span');
	label.className = 'fmg-as';
	label.dataset.fmgAccount = account.accountKey;
	label.title = accountLabel(account);
	const picture = image(mediaUrl(account.accountKey, 'avatars', account.user.id, account.user.avatar, 64), acronym(accountName(account)).slice(0, 2));
	picture.classList.add('fmg-as-picture');
	label.append(document.createTextNode(say('en tant que', 'as')), picture, document.createTextNode(handle));
	if (state.internals) {
		label.classList.add('fmg-as-switch');
		label.addEventListener('mouseenter', () => showAccountPicker(label));
		label.addEventListener('mouseleave', (event) => leaveTowardsPicker(event));
	}
	title.append(label);
}

// Hovering "as @name" opens the list of signed-in accounts, centred on the
// line (it grows as much upwards as downwards). A click sends the friend
// request from another account: the app switches to it and the page comes back.

let pickerTimer = null;
let pickerAim = null;

function stopAiming() {
	if (!pickerAim) return;
	document.removeEventListener('pointermove', pickerAim, true);
	pickerAim = null;
}

function hideAccountPicker(now) {
	clearTimeout(pickerTimer);
	const close = () => {
		stopAiming();
		document.querySelector('.fmg-picker')?.remove();
		document.querySelector('.fmg-as-open')?.classList.remove('fmg-as-open');
	};
	if (now) close();
	else pickerTimer = setTimeout(close, 180);
}

/** True when point p is inside the triangle a, b, c. */
function inTriangle(p, a, b, c) {
	const side = (u, v, w) => (u.x - w.x) * (v.y - w.y) - (v.x - w.x) * (u.y - w.y);
	const d1 = side(p, a, b);
	const d2 = side(p, b, c);
	const d3 = side(p, c, a);
	return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

/**
 * Hover zone: after the pointer leaves "as @name", the menu stays open as long
 * as the pointer moves inside the trapezoid that joins the far edge of
 * "as @name" to the whole near edge of the menu (both with a margin), so that
 * a diagonal move reaches the menu. It closes as soon as the pointer leaves
 * that zone, or rests outside the menu.
 */
function leaveTowardsPicker(event) {
	const picker = document.querySelector('.fmg-picker');
	const label = event.currentTarget;
	if (!picker || !(label instanceof Element)) return;
	stopAiming();
	const margin = 12;
	const box = picker.getBoundingClientRect();
	const from = label.getBoundingClientRect();
	const towardsRight = box.left >= from.right - 1;
	// The zone starts at the far edge of "as @name": the whole label is inside it.
	const startX = towardsRight ? from.left : from.right;
	const near = towardsRight ? box.left : box.right;
	const zone = [
		{x: startX, y: from.top - margin},
		{x: near, y: box.top - margin},
		{x: near, y: box.bottom + margin},
		{x: startX, y: from.bottom + margin},
	];
	const inZone = (point) => inTriangle(point, zone[0], zone[1], zone[2]) || inTriangle(point, zone[0], zone[2], zone[3]);
	const rest = () => {
		clearTimeout(pickerTimer);
		pickerTimer = setTimeout(() => hideAccountPicker(true), 350);
	};
	pickerAim = (move) => {
		const point = {x: move.clientX, y: move.clientY};
		if (point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom) {
			stopAiming();
			clearTimeout(pickerTimer);
		} else if (label.contains(document.elementFromPoint(point.x, point.y))) {
			stopAiming();
			clearTimeout(pickerTimer);
		} else if (inZone(point)) {
			rest();
		} else {
			hideAccountPicker(true);
		}
	};
	document.addEventListener('pointermove', pickerAim, true);
	rest();
}

function showAccountPicker(label) {
	clearTimeout(pickerTimer);
	if (document.querySelector('.fmg-picker')) return;
	const active = activeAccountKey();
	const order = accountOrder();
	const accounts = state.accounts.slice().sort((a, b) => order.indexOf(a.accountKey) - order.indexOf(b.accountKey));
	// Same look as the app's context menus (and the extension's right-click menu).
	const picker = document.createElement('div');
	picker.className = 'fmg-menu fmg-picker';
	picker.setAttribute('role', 'menu');
	for (const account of accounts) {
		const item = document.createElement('button');
		item.type = 'button';
		item.className = 'fmg-menu-item';
		item.setAttribute('role', 'menuitem');
		item.title = accountLabel(account);
		const label = document.createElement('span');
		label.className = 'fmg-menu-label';
		label.textContent = `@${account.user.username || accountName(account)}`;
		const host = document.createElement('span');
		host.className = 'fmg-picker-host';
		host.textContent = ` · ${instanceHost(account.accountKey)}`;
		label.append(host);
		const icon = document.createElement('span');
		icon.className = 'fmg-menu-icon';
		icon.append(image(mediaUrl(account.accountKey, 'avatars', account.user.id, account.user.avatar, 32), acronym(accountName(account)).slice(0, 1)));
		item.append(label, icon);
		if (account.accountKey === active) {
			item.setAttribute('aria-current', 'true');
			item.classList.add('fmg-picker-active');
		} else {
			item.addEventListener('click', () => {
				hideAccountPicker(true);
				const addFriendTab = () => document.querySelector('[data-flx="channel.direct-message.dm-friends-view.tab-button.set-active-tab--4"]')?.click();
				openRoute(account, `${account.accountKey}\n@me`, '/channels/@me', '/channels/@me', addFriendTab);
			});
		}
		picker.append(item);
	}
	picker.addEventListener('mouseenter', () => {
		stopAiming();
		clearTimeout(pickerTimer);
	});
	picker.addEventListener('mouseleave', () => hideAccountPicker(false));
	document.body.append(picker);
	label.classList.add('fmg-as-open');
	const box = label.getBoundingClientRect();
	// Measured without the opening animation's scale.
	const size = {width: picker.offsetWidth, height: picker.offsetHeight};
	const top = Math.max(8, Math.min(window.innerHeight - size.height - 8, box.top + box.height / 2 - size.height / 2));
	// At the right of "as @name", so that the title stays visible.
	picker.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - size.width - 8, box.right + 8)))}px`;
	picker.style.top = `${Math.round(top)}px`;
	// The list unfolds from the line: as much upwards as downwards.
	picker.style.transformOrigin = `50% ${Math.round(box.top + box.height / 2 - top)}px`;
}

// --- Friends view (Online, All, Pending): the friends and requests of the other accounts ---
// Each tab also gets the entries of the other accounts, one section per
// account, drawn like the app's own rows. A filter under the search box
// narrows the view to one account.

const FRIENDS_VIEW_SELECTOR = '[data-flx="channel.direct-message.dm-friends-view.content"]';
const FRIENDS_SEARCH_SELECTOR = '[data-flx="channel.direct-message.dm-friends-view.search-wrapper"]';
const FRIENDS_BODY_SELECTOR = '[data-flx="channel.direct-message.dm-friends-view.tab-body"]';
const FRIENDS_TAB_SELECTOR = '[id^="dm-friends-tab-"][aria-selected="true"]';
const FRIENDS_LIST_SELECTOR = '[data-flx="channel.friends.views.friends-list.friends-list-container"]';
const PENDING_SELECTOR = '[data-flx="channel.friends.views.pending-friends-view.pending-view-container"]';
const FRIEND_NAME_ROW_SELECTOR = '[data-flx="channel.friends.friend-list-item.friend-name-row"]';
const TAB_CONTAINERS = {online: FRIENDS_LIST_SELECTOR, all: FRIENDS_LIST_SELECTOR, pending: PENDING_SELECTOR};

let friendClassHash;
/** The app's class for a part of a friend row, e.g. "friendName". */
function friendClass(name) {
	if (friendClassHash === undefined) friendClassHash = styleHash(/FriendListItem\\?\.module__friendListItem___([A-Za-z0-9]+)/);
	return friendClassHash ? `FriendListItem.module__${name}___${friendClassHash}` : '';
}
let sectionClassHash;
function sectionClass(name) {
	if (sectionClassHash === undefined) sectionClassHash = styleHash(/FriendsListSection\\?\.module__sectionTitle___([A-Za-z0-9]+)/);
	return sectionClassHash ? `FriendsListSection.module__${name}___${sectionClassHash}` : '';
}

function handle(account) {
	return `@${account.user.username || accountName(account)}`;
}

/** "name@instance": where an account lives, for the friends view. */
function where(account) {
	const name = account.user.username || accountName(account);
	const host = instanceHost(account.accountKey);
	return host ? `${name}@${host}` : `@${name}`;
}

function onLabel(account) {
	const label = document.createElement('span');
	label.className = 'fmg-on';
	label.textContent = `${say('sur', 'on')} ${where(account)}`;
	label.title = accountLabel(account);
	return label;
}

function statusText(status) {
	switch (status) {
		case 'online':
			return say('En ligne', 'Online');
		case 'idle':
			return say('Inactif', 'Idle');
		case 'dnd':
			return say('Ne pas déranger', 'Do not disturb');
		default:
			return say('Hors ligne', 'Offline');
	}
}

/** Makes an element act as a button: click, Enter and Space run the action. Only when the app's internals are there. */
function activate(node, action, title) {
	if (!state.internals) return;
	node.classList.add('fmg-active');
	node.setAttribute('role', 'button');
	node.tabIndex = 0;
	if (title) node.title = title;
	node.addEventListener('click', action);
	node.addEventListener('keydown', (event) => {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			action();
		}
	});
}

/** A friend or a pending request of another account, drawn like the app's own rows (without their buttons). */
function friendRow(account, entry, tab) {
	const row = document.createElement('div');
	row.className = `${friendClass('friendListItem')} fmg-friend`;
	const name = entry.user.globalName || entry.user.username || '?';
	activate(
		row,
		() => openRoute(account, `${account.accountKey}\n@me\n${tab}`, '/channels/@me', '/channels/@me', () => document.querySelector(`[id="dm-friends-tab-${tab}"]`)?.click()),
		say(`Ouvrir sur ${accountLabel(account)}`, `Open on ${accountLabel(account)}`),
	);
	const info = document.createElement('div');
	info.className = friendClass('friendInfo');
	const picture = image(mediaUrl(account.accountKey, 'avatars', entry.user.id, entry.user.avatar, 64), acronym(name).slice(0, 2));
	picture.classList.add('fmg-friend-picture');
	if (entry.status) {
		const dot = document.createElement('span');
		dot.className = 'fmg-status';
		dot.dataset.status = entry.status;
		picture.append(dot);
	}
	const details = document.createElement('div');
	details.className = friendClass('friendDetails');
	const nameRow = document.createElement('div');
	nameRow.className = friendClass('friendNameRow');
	const nameText = document.createElement('span');
	nameText.className = friendClass('friendName');
	nameText.textContent = name;
	nameRow.append(nameText);
	if (entry.user.username && entry.user.username !== name) {
		const tag = document.createElement('span');
		tag.className = friendClass('friendTag');
		tag.textContent = entry.user.username;
		nameRow.append(tag);
	}
	nameRow.append(onLabel(account));
	const sub = document.createElement('span');
	sub.className = friendClass('friendSubtext');
	sub.textContent = entry.direction
		? entry.direction === 'incoming'
			? say('Demande reçue', 'Incoming friend request')
			: say('Demande envoyée', 'Outgoing friend request')
		: statusText(entry.status);
	details.append(nameRow, sub);
	info.append(picture, details);
	row.append(info);
	return row;
}

const FRIENDS_SEARCH_INPUT_SELECTOR = '[data-flx="channel.direct-message.dm-friends-view.input.set-search-query"]';

/** The app's search box, lower case, trimmed. Our sections follow it like the app's own list. */
function friendsQuery() {
	return (document.querySelector(FRIENDS_SEARCH_INPUT_SELECTOR)?.value ?? '').trim().toLowerCase();
}

/** What a tab shows for an account: its online friends, all its friends, or its pending requests. */
function tabEntries(account, tab, query = '') {
	let entries = tab === 'pending' ? (account.requests ?? []) : (account.friends ?? []);
	if (tab === 'online') entries = entries.filter((friend) => friend.status !== 'offline' && friend.status !== 'invisible');
	if (query) entries = entries.filter((entry) => `${entry.user.globalName ?? ''} ${entry.user.username ?? ''}`.toLowerCase().includes(query));
	return entries;
}

function friendsSection(account, tab, entries) {
	const box = document.createElement('div');
	box.className = 'fmg-friends-section';
	box.dataset.fmgAccount = account.accountKey;
	const title = document.createElement('div');
	title.className = sectionClass('sectionTitle') || 'fmg-friends-title';
	const word = tab === 'pending' ? say('En attente sur', 'Pending on') : tab === 'online' ? say('En ligne sur', 'Online on') : say('Amis sur', 'Friends on');
	title.textContent = `${word} ${where(account)} — ${entries.length}`;
	const content = document.createElement('div');
	content.className = sectionClass('sectionContent');
	for (const entry of entries) content.append(friendRow(account, entry, tab));
	box.append(title, content);
	return box;
}

// --- The account filter under the search box: "ALL" or one account ---

const FILTER_ICON =
	'<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M230.6 49.5A15.8 15.8 0 0 0 216 40H40a16 16 0 0 0-12.2 26.2L96 148.1V216a16 16 0 0 0 24.8 13.3l32-21.3a16 16 0 0 0 7.2-13.3v-46.6l68.2-81.9a15.8 15.8 0 0 0 2.4-16.7ZM144 142.2V194.7l-32 21.3V142.2L40 56h176Z"/></svg>';
const CHEVRON_ICON = '<svg viewBox="0 0 256 256" fill="none" stroke="currentColor" stroke-width="22" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m56 96 72 72 72-72"/></svg>';

function filterAccount() {
	return state.accounts.find((item) => item.accountKey === state.friendsFilter) ?? null;
}

function filterMenu(button) {
	const current = state.friendsFilter;
	const order = accountOrder();
	const accounts = state.accounts.slice().sort((a, b) => order.indexOf(a.accountKey) - order.indexOf(b.accountKey));
	const pick = (key) => {
		state.friendsFilter = key;
		schedule();
	};
	const items = [
		{label: say('Tous les comptes', 'All accounts'), icon: FILTER_ICON, current: current === null, action: () => pick(null)},
		...accounts.map((account) => ({label: `@${account.user.username || accountName(account)} · ${instanceHost(account.accountKey)}`, account, current: current === account.accountKey, action: () => pick(account.accountKey)})),
	];
	const box = button.getBoundingClientRect();
	openMenu(box.left, box.bottom + 4, [items]);
}

function renderFriendsFilter(view, visible) {
	let filter = view.querySelector(':scope > .fmg-filter');
	if (!visible) {
		filter?.remove();
		return;
	}
	const search = view.querySelector(FRIENDS_SEARCH_SELECTOR);
	if (!search) return;
	if (!filter) {
		filter = document.createElement('div');
		filter.className = 'fmg-filter';
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'fmg-filter-button';
		button.setAttribute('aria-haspopup', 'menu');
		button.addEventListener('click', () => filterMenu(button));
		filter.append(button);
	}
	if (filter.previousElementSibling !== search) search.after(filter);
	const account = filterAccount();
	const text = account ? where(account) : say('TOUS', 'ALL');
	const button = filter.firstElementChild;
	if (button.dataset.fmgText !== text) {
		button.dataset.fmgText = text;
		button.replaceChildren();
		const icon = document.createElement('span');
		icon.className = 'fmg-filter-icon';
		icon.innerHTML = FILTER_ICON;
		const label = document.createElement('span');
		label.className = 'fmg-filter-text';
		label.textContent = text;
		const chevron = document.createElement('span');
		chevron.className = 'fmg-filter-chevron';
		chevron.innerHTML = CHEVRON_ICON;
		button.append(icon, label, chevron);
		button.title = account ? accountLabel(account) : say('Filtrer par compte', 'Filter by account');
	}
}

function renderFriendsView() {
	const view = document.querySelector(FRIENDS_VIEW_SELECTOR);
	const active = activeAccountKey();
	const account = state.accounts.find((item) => item.accountKey === active);
	const enabled = Boolean(view && account && state.accounts.length >= 2);
	if (view) renderFriendsFilter(view, enabled);
	const body = document.querySelector(FRIENDS_BODY_SELECTOR);
	const tab = document.querySelector(FRIENDS_TAB_SELECTOR)?.id.replace('dm-friends-tab-', '') ?? null;
	const container = tab && TAB_CONTAINERS[tab] ? document.querySelector(TAB_CONTAINERS[tab]) : null;
	const show = Boolean(enabled && body && tab && TAB_CONTAINERS[tab]);
	if (!state.accounts.some((item) => item.accountKey === state.friendsFilter)) state.friendsFilter = null;

	// "on @account" after each row of the active account (not after ours, which carry their own).
	const text = account ? `${say('sur', 'on')} ${where(account)}` : '';
	for (const old of document.querySelectorAll('.fmg-on')) {
		if (old.closest('.fmg-friends-host')) continue;
		if (!show || !container?.contains(old) || old.textContent !== text) old.remove();
	}
	if (show && container) {
		for (const row of container.querySelectorAll(FRIEND_NAME_ROW_SELECTOR)) {
			if (!row.querySelector(':scope > .fmg-on')) row.append(onLabel(account));
		}
	}

	// The app's own rows are hidden when the filter names another account.
	if (body) {
		if (show && state.friendsFilter && state.friendsFilter !== active) body.dataset.fmgFilter = 'other';
		else delete body.dataset.fmgFilter;
	}

	// The entries of the other accounts, one section per account, after the app's own.
	const query = friendsQuery();
	const others = show
		? state.accounts.filter(
				(item) => item.accountKey !== active && !isHidden(item.accountKey) && (!state.friendsFilter || state.friendsFilter === item.accountKey) && tabEntries(item, tab, query).length > 0,
			)
		: [];
	let host = document.querySelector('.fmg-friends-host');
	if (others.length === 0 || !body) {
		host?.remove();
		delete body?.dataset.fmgSections;
		return;
	}
	// The app's "nobody here" message fills the whole tab: hidden while there is something to show.
	body.dataset.fmgSections = '';
	if (!host) {
		host = document.createElement('div');
		host.className = 'fmg-friends-host';
	}
	const nodes = others.map((item) => {
		const entries = tabEntries(item, tab, query);
		const signature = JSON.stringify([tab, Boolean(state.internals), mediaEndpoint(item.accountKey), entries, friendClass('friendListItem')]);
		return reuse(`friends\n${item.accountKey}`, signature, () => friendsSection(item, tab, entries));
	});
	setChildren(host, nodes);
	// Last in the app's list, even after the app adds a section of its own.
	const target = container ?? body;
	if (host.parentElement !== target || target.lastElementChild !== host) target.append(host);
}

// --- Rendering ---

function acronym(name) {
	return String(name)
		.split(/\s+/)
		.filter(Boolean)
		.map((word) => Array.from(word)[0])
		.join('')
		.slice(0, 3);
}

function accountLabel(account) {
	const name = accountName(account);
	const host = instanceHost(account.accountKey);
	return host ? `${name} · ${host}` : name;
}

function image(url, fallbackText) {
	const holder = document.createElement('span');
	holder.className = 'fmg-icon';
	const showText = () => {
		holder.replaceChildren();
		holder.classList.add('fmg-icon-text');
		holder.textContent = fallbackText;
	};
	if (!url) {
		showText();
		return holder;
	}
	const img = document.createElement('img');
	img.alt = '';
	img.draggable = false;
	img.addEventListener('error', showText, {once: true});
	img.src = url;
	holder.append(img);
	return holder;
}

// --- Waiting screen shown in the empty page while the app changes account ---

/**
 * Draws the waiting scene. The Fluxer mark (two waves on a rounded square)
 * appears; a little paddler in a kayak drops into it from above with a few
 * splashes, then paddles in the centre while the square widens, with moving
 * waves, up to the width of the account picture.
 *
 * The widening shape is the overlap of two clipping boxes (one gives the left
 * edge, one the right edge) that slide apart. Every part only moves, turns or
 * fades, so the browser runs the whole scene on its own thread.
 */
function waitingScene() {
	const wave = (y) => {
		let path = `M-11 ${y}`;
		for (let x = -11; x < 250; x += 21.333) path += ' q5.333 -7.5 10.667 0 t10.666 0';
		return `<path d="${path}"/>`;
	};
	const waves = `<svg class="fmg-waves" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 64"><g fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round">${wave(34)}${wave(47)}</g></svg>`;
	// Kayak seen from the side, in two layers so that the paddle can turn on its
	// own: the hull with the little paddler (head, body, arms), and the double paddle.
	const frame = 'xmlns="http://www.w3.org/2000/svg" viewBox="-16 -15 32 22"';
	const boat =
		`<svg class="fmg-boat" ${frame}>` +
		'<path d="M-14 0 C-7 5.5 7 5.5 14 0 C7 1.6 -7 1.6 -14 0 Z" fill="#fff" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/>' +
		'<g fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
		'<path d="M0 0.6 L0.8 -6"/><path d="M0.8 -5.6 L-3 -5 M0.8 -5.6 L3.6 -3.6"/></g>' +
		'<circle cx="1.2" cy="-9.6" r="2.7" fill="#fff"/>' +
		'</svg>';
	const paddle =
		`<svg class="fmg-paddle" ${frame}>` +
		'<path d="M-10 -9 L10 0" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>' +
		'<ellipse cx="-10.6" cy="-9.3" rx="2.7" ry="1.5" fill="#fff" transform="rotate(24 -10.6 -9.3)"/>' +
		'<ellipse cx="10.6" cy="0.3" rx="2.7" ry="1.5" fill="#fff" transform="rotate(24 10.6 0.3)"/>' +
		'</svg>';
	return (
		`<span class="fmg-logo"><span class="fmg-clip-left"><span class="fmg-clip-right"><span class="fmg-water">${waves}</span></span></span></span>` +
		`<span class="fmg-travel"><span class="fmg-drops"><i></i><i></i><i></i><i></i><i></i></span>` +
		`<span class="fmg-drop"><span class="fmg-kayak">${boat}${paddle}</span></span></span>`
	);
}

/** Builds the waiting screen: "Login", the account picture, the account name, the waiting scene. */
function showSplash(account) {
	hideSplash();
	const content = document.querySelector(CONTENT_SELECTOR);
	if (!content) return;
	const box = content.getBoundingClientRect();
	const splash = document.createElement('div');
	splash.className = 'fmg-splash';
	splash.setAttribute('role', 'status');
	Object.assign(splash.style, {left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`});
	const name = accountName(account);
	const host = instanceHost(account.accountKey);
	const title = document.createElement('div');
	title.className = 'fmg-splash-title';
	title.textContent = 'Login';
	const picture = image(mediaUrl(account.accountKey, 'avatars', account.user.id, account.user.avatar, 256), acronym(name).slice(0, 2));
	picture.className = picture.className.replace('fmg-icon', 'fmg-splash-picture');
	const label = document.createElement('div');
	label.className = 'fmg-splash-name';
	label.textContent = name;
	const where = document.createElement('div');
	where.className = 'fmg-splash-host';
	where.textContent = host;
	const badge = document.createElement('div');
	badge.className = 'fmg-scene';
	badge.innerHTML = waitingScene();
	const note = document.createElement('div');
	note.className = 'fmg-splash-note';
	note.textContent = /^fr\b/i.test(navigator.language || '') ? 'chargement' : 'loading';
	// Three dots that come one after the other, in a loop: .  ..  ...
	const dots = document.createElement('span');
	dots.className = 'fmg-dots';
	dots.innerHTML = '<i>.</i><i>.</i><i>.</i>';
	note.append(dots);
	splash.append(title, picture, label, where, badge, note);
	document.body.append(splash);
	state.splash = splash;
}

/** Removes the waiting screen at once: the new page then fades in. */
function hideSplash() {
	state.splash?.remove();
	state.splash = null;
}

/** Waits until the clicked page is on screen and has stopped changing. */
function whenLoaded(path, isCurrent) {
	return new Promise((resolve) => {
		const startedAt = performance.now();
		let lastChange = performance.now();
		const watcher = new MutationObserver(() => {
			lastChange = performance.now();
		});
		const content = document.querySelector(CONTENT_SELECTOR);
		if (content) watcher.observe(content, {childList: true, subtree: true});
		const check = () => {
			const now = performance.now();
			const onTarget = location.pathname.startsWith(path);
			const quiet = now - lastChange >= LOAD_QUIET_MS;
			if (!isCurrent() || (onTarget && quiet) || now - startedAt >= LOAD_TIMEOUT_MS) {
				watcher.disconnect();
				resolve();
			} else {
				setTimeout(check, 40);
			}
		};
		check();
	});
}

function openGuild(account, guild) {
	if (!state.internals) return;
	const route = state.internals.routes.guildChannel(guild.id);
	openRoute(account, `${account.accountKey}\n${guild.id}`, route, `/channels/${guild.id}`);
}

function openDm(account, dm) {
	if (!state.internals) return;
	const route = state.internals.routes.dmChannel(dm.channelId);
	openRoute(account, dmKey(dm), route, route);
}

/**
 * Opens a page of another account. To the user: the page fades out, the clicked
 * icon shows a loader, and the new page fades in once it is loaded. The pages
 * that the app shows in between (it passes through other guilds) stay hidden.
 */
function openRoute(account, token, route, path, then) {
	if (!state.internals || state.switching) return;
	const isCurrent = () => state.switching === token;
	const root = document.documentElement;
	state.switching = token;
	state.switchStartedAt = performance.now();
	root.dataset.fmgFade = token;
	// While it changes account, the app shows its top notice bar for a fraction
	// of a second, which pushes the whole window down and up again. If no bar was
	// shown before the click, a bar is kept hidden until the app has settled.
	const bar = document.querySelector(NOTICE_BAR_SELECTOR);
	if (!bar || bar.getBoundingClientRect().height === 0) root.dataset.fmgHoldBar = token;
	showSplash(account);
	render();
	const startedAt = performance.now();
	const finish = () => {
		if (!isCurrent()) return;
		// Remember how long a switch takes, to pace the next loader.
		const elapsed = performance.now() - startedAt;
		if (elapsed < SWITCH_TIMEOUT_MS) state.switchMs = Math.max(400, state.switchMs * 0.5 + elapsed * 0.5);
		state.switching = null;
		render();
		if (root.dataset.fmgFade === token) delete root.dataset.fmgFade;
		hideSplash();
		setTimeout(() => {
			if (root.dataset.fmgHoldBar === token) delete root.dataset.fmgHoldBar;
		}, BAR_SETTLE_MS);
	};
	// Never stay hidden if the app does not answer.
	setTimeout(finish, SWITCH_TIMEOUT_MS);
	// The app blocks the page for several hundred milliseconds when it changes
	// account. The waiting scene must be on screen before that: once the browser
	// has drawn it, it keeps animating it by itself, even while the page is blocked.
	const faded = new Promise((resolve) => setTimeout(resolve, FADE_MS));
	const drawn = new Promise((resolve) => {
		const giveUp = setTimeout(resolve, 400);
		requestAnimationFrame(() =>
			requestAnimationFrame(() => {
				clearTimeout(giveUp);
				resolve();
			}),
		);
	});
	Promise.all([faded, drawn])
		.then(() => state.internals.switchToOtherAccount(account.accountKey, route))
		.catch((error) => console.warn('[fluxer-multiguild] switch failed', error))
		.then(() => whenLoaded(path, isCurrent))
		.finally(() => {
			finish();
			then?.();
		});
}

function guildButton(account, guild) {
	const button = document.createElement('button');
	button.type = 'button';
	button.className = 'fmg-guild';
	const key = `${account.accountKey}\n${guild.id}`;
	button.dataset.fmgKey = key;
	if (state.internals) {
		button.title = `${guild.name} — ${accountLabel(account)}`;
		button.addEventListener('click', () => openGuild(account, guild));
	} else {
		button.disabled = true;
		button.title = `${guild.name} — ${accountLabel(account)} (fluxer-multiguild: switching is unavailable in this Fluxer version)`;
	}
	button.setAttribute('aria-label', button.title);
	button.append(image(guild.iconUrl ?? mediaUrl(account.accountKey, 'icons', guild.id, guild.icon, 128), acronym(guild.name)));
	appendActivity(button, state.activity.get(key));
	return button;
}

/** A number of mentions in a red pill, or else a small white mark for "something new". */
function appendActivity(button, activity) {
	if (!state.options.showBadges) return;
	if (activity?.mentions > 0) {
		const badge = document.createElement('span');
		badge.className = 'fmg-badge';
		badge.textContent = activity.mentions > 99 ? '99+' : String(activity.mentions);
		button.append(badge);
	} else if (activity?.unread) {
		const dot = document.createElement('span');
		dot.className = 'fmg-unread';
		button.append(dot);
	}
}

// --- Direct messages of the other accounts, at the top of the guild column ---

function dmKey(dm) {
	return `${dm.accountKey}\n@me\n${dm.channelId}`;
}

function dmName(dm) {
	if (dm.name) return dm.name;
	const names = dm.recipients.map((user) => user?.globalName || user?.username).filter(Boolean);
	return names.length > 0 ? names.join(', ') : '?';
}

/** A direct message as the app shows it in its own column: the person's picture. */
function dmButton(account, dm) {
	const button = document.createElement('button');
	button.type = 'button';
	button.className = 'fmg-guild fmg-dm';
	button.dataset.fmgKey = dmKey(dm);
	button.dataset.fmgAccount = account.accountKey;
	const name = dmName(dm);
	if (state.internals) {
		button.title = `${name} — ${accountLabel(account)}`;
		button.addEventListener('click', () => openDm(account, dm));
	} else {
		button.disabled = true;
		button.title = `${name} — ${accountLabel(account)} (fluxer-multiguild: switching is unavailable in this Fluxer version)`;
	}
	button.setAttribute('aria-label', button.title);
	// A group shows its first member: the cache of a background account has no group picture.
	const person = dm.recipients.find((user) => user?.avatar) ?? dm.recipients[0];
	button.append(image(person ? mediaUrl(account.accountKey, 'avatars', person.id, person.avatar, 128) : null, acronym(name).slice(0, 2)));
	button.append(accountMark(account));
	appendActivity(button, {mentions: dm.mentions, unread: true});
	return button;
}

/** The small picture of the account, at the bottom left of a direct message. */
function accountMark(account) {
	const name = accountName(account);
	const mark = image(mediaUrl(account.accountKey, 'avatars', account.user.id, account.user.avatar, 32), acronym(name).slice(0, 1));
	mark.classList.add('fmg-mark');
	return mark;
}

function accountHead(account) {
	const head = document.createElement('div');
	head.className = 'fmg-account';
	head.title = accountLabel(account);
	head.dataset.fmgAccount = account.accountKey;
	const name = accountName(account);
	head.append(image(mediaUrl(account.accountKey, 'avatars', account.user.id, account.user.avatar, 64), acronym(name).slice(0, 2)));
	return head;
}

// --- Moving a group by dragging it ---
// The whole group follows the pointer, and a bar shows where it will land.

function startDrag(event, account, picture) {
	event.stopPropagation();
	closeMenu();
	state.dragKey = account.accountKey;
	event.dataTransfer.effectAllowed = 'move';
	event.dataTransfer.setData('text/plain', '');
	const box = picture.getBoundingClientRect();
	try {
		event.dataTransfer.setDragImage(picture, event.clientX - box.left, event.clientY - box.top);
	} catch {}
	// The group stays in place, dimmed, until it is dropped.
	const list = document.querySelector(LIST_SELECTOR);
	for (const node of list?.querySelectorAll(`[data-fmg-account="${CSS.escape(account.accountKey)}"]`) ?? []) {
		node.closest('.fmg-section, .fmg-active-head')?.classList.add('fmg-dragging');
	}
	if (list && account.accountKey === list.dataset.fmgOwner) list.dataset.fmgDragOwner = '';
}

function endDrag() {
	if (!state.dragKey) return;
	state.dragKey = null;
	state.dropAt = null;
	state.dropBar?.remove();
	for (const node of document.querySelectorAll('.fmg-dragging')) node.classList.remove('fmg-dragging');
	const list = document.querySelector(LIST_SELECTOR);
	if (list) delete list.dataset.fmgDragOwner;
	schedule();
}

/**
 * The group of the active account is made of the app's own rows. To drag it as
 * one piece, a copy of the head and of those rows is laid exactly over it for an
 * instant: the browser takes its picture, then the copy is removed.
 */
function ownerPicture(list, head) {
	const ghost = document.createElement('div');
	ghost.className = 'fmg-section fmg-ghost';
	ghost.setAttribute('aria-hidden', 'true');
	const copy = head.cloneNode(true);
	delete copy.dataset.fmgAccount;
	ghost.append(copy);
	for (const row of list.children) {
		if (row.classList.contains('fmg-host') || !row.querySelector(NATIVE_GUILD_ROW_SELECTOR)) continue;
		ghost.append(row.cloneNode(true));
	}
	ghost.style.top = `${Math.round(head.getBoundingClientRect().top - list.getBoundingClientRect().top)}px`;
	list.append(ghost);
	setTimeout(() => ghost.remove(), 0);
	return ghost;
}

/** Every group on screen, from top to bottom: its account, its top and its bottom. */
function groupBoxes(list) {
	const boxes = [];
	for (const node of list.querySelectorAll(':scope > .fmg-host > .fmg-section, :scope > .fmg-host > .fmg-active-head')) {
		const key = node.dataset.fmgAccount;
		if (!key) continue;
		const box = node.getBoundingClientRect();
		let bottom = box.bottom;
		if (node.classList.contains('fmg-active-head')) {
			const frame = list.querySelector(':scope > .fmg-frame');
			if (frame) bottom = frame.getBoundingClientRect().bottom;
		}
		boxes.push({key, top: box.top, bottom});
	}
	return boxes.sort((a, b) => a.top - b.top);
}

/** Where the dragged group would land for this pointer height, or null when it would not move. */
function dropSpot(list, y) {
	const boxes = groupBoxes(list);
	if (boxes.length < 2) return null;
	let index = boxes.findIndex((box) => y < (box.top + box.bottom) / 2);
	if (index < 0) index = boxes.length;
	const above = boxes[index - 1];
	const below = boxes[index];
	if (above?.key === state.dragKey || below?.key === state.dragKey) return null;
	if (below) return {key: below.key, after: false, y: above ? (above.bottom + below.top) / 2 : below.top - 3};
	return {key: above.key, after: true, y: above.bottom + 3};
}

function showDropBar(list, spot) {
	state.dropAt = spot;
	if (!spot) {
		state.dropBar?.remove();
		return;
	}
	if (!state.dropBar) {
		state.dropBar = document.createElement('div');
		state.dropBar.className = 'fmg-drop-bar';
		state.dropBar.setAttribute('aria-hidden', 'true');
	}
	if (state.dropBar.parentElement !== list) list.append(state.dropBar);
	state.dropBar.style.top = `${Math.round(spot.y - list.getBoundingClientRect().top)}px`;
}

const wiredLists = new WeakSet();

/** The whole column receives the dragged group, the app's own rows included. */
function wireDrop(list) {
	if (wiredLists.has(list)) return;
	wiredLists.add(list);
	list.addEventListener('dragover', (event) => {
		if (!state.dragKey) return;
		event.preventDefault();
		event.stopPropagation();
		event.dataTransfer.dropEffect = 'move';
		showDropBar(list, dropSpot(list, event.clientY));
	});
	list.addEventListener('dragleave', (event) => {
		if (state.dragKey && !list.contains(event.relatedTarget)) showDropBar(list, null);
	});
	list.addEventListener('drop', (event) => {
		if (!state.dragKey) return;
		event.preventDefault();
		event.stopPropagation();
		const dragKey = state.dragKey;
		const spot = dropSpot(list, event.clientY);
		endDrag();
		if (spot) moveAccount(dragKey, spot.key, spot.after);
	});
}

function makeDraggable(node, account, picture) {
	node.draggable = true;
	node.addEventListener('dragstart', (event) => startDrag(event, account, picture()));
	node.addEventListener('dragend', (event) => {
		event.stopPropagation();
		endDrag();
	});
}

function section(account) {
	const box = document.createElement('div');
	box.className = 'fmg-section';
	box.dataset.fmgAccount = account.accountKey;
	box.append(accountHead(account));
	for (const guild of guildsOf(account)) box.append(guildButton(account, guild));
	makeDraggable(box, account, () => box);
	return box;
}

// --- Right click: hide an account, show it again ---

const COLUMN_SELECTOR = '[data-flx^="app.guilds-layout.guild-list"]';
// The app's own items keep the app's own menu.
const NATIVE_ITEM_SELECTOR = 'button, a, [role="button"], [role="link"], [data-guild-id], [data-flx*="guild-folder-item"], [data-flx*="dm-list"]';

function accountName(account) {
	return account.user.globalName || account.user.username || '?';
}

// Icons drawn like the app's own menu icons (1.125rem, at the right of the label).
const ICONS = {
	hide:
		'<svg viewBox="0 0 256 256" fill="none" stroke="currentColor" stroke-width="18" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
		'<path d="M48 40l160 176"/><path d="M154.9 157.6A40 40 0 0 1 101.1 98.4"/>' +
		'<path d="M74 68.6C33.2 89.2 16 128 16 128s32 72 112 72a118 118 0 0 0 54-12.6"/>' +
		'<path d="M208.6 169.1C230.4 149.6 240 128 240 128S208 56 128 56a126 126 0 0 0-20.8 1.7"/></svg>',
	show:
		'<svg viewBox="0 0 256 256" fill="none" stroke="currentColor" stroke-width="18" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
		'<path d="M128 56C48 56 16 128 16 128s32 72 112 72 112-72 112-72-32-72-112-72Z"/><circle cx="128" cy="128" r="40"/></svg>',
};

function onContextMenu(event) {
	const target = event.target instanceof Element ? event.target : null;
	if (!target?.closest(COLUMN_SELECTOR)) return;
	const mine = target.closest('.fmg-host, .fmg-frame');
	if (!mine && target.closest(NATIVE_ITEM_SELECTOR)) return;
	const key = target.closest('[data-fmg-account]')?.dataset.fmgAccount ?? null;
	const groups = [];
	const account = key ? state.accounts.find((item) => item.accountKey === key) : null;
	if (account) {
		const active = key === activeAccountKey();
		groups.push([
			{
				label: say('Masquer ce compte', 'Hide this account'),
				icon: ICONS.hide,
				disabled: active,
				title: active ? say('Le compte actif ne peut pas être masqué.', 'The active account cannot be hidden.') : accountLabel(account),
				action: () => setHidden(key, true),
			},
		]);
	}
	const hidden = state.accounts.filter((item) => isHidden(item.accountKey));
	if (hidden.length > 0) {
		const group = hidden.map((item) => ({
			label: say(`Afficher ${accountName(item)}`, `Show ${accountName(item)}`),
			title: accountLabel(item),
			account: item,
			action: () => setHidden(item.accountKey, false),
		}));
		if (hidden.length > 1) {
			group.push({
				label: say('Afficher tous les comptes', 'Show all accounts'),
				icon: ICONS.show,
				action: () => {
					state.hidden = [];
					saveSettings();
					schedule();
				},
			});
		}
		groups.push(group);
	}
	if (groups.length === 0) return;
	event.preventDefault();
	event.stopPropagation();
	openMenu(event.clientX, event.clientY, groups);
}

/** A menu in the style of the app's own context menus: groups of items, a thin line between groups. */
function openMenu(x, y, groups) {
	closeMenu();
	const menu = document.createElement('div');
	menu.className = 'fmg-menu';
	menu.setAttribute('role', 'menu');
	groups.forEach((group, index) => {
		if (index > 0) {
			const line = document.createElement('div');
			line.className = 'fmg-menu-separator';
			line.setAttribute('role', 'separator');
			menu.append(line);
		}
		for (const item of group) {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'fmg-menu-item';
			button.setAttribute('role', 'menuitem');
			if (item.title) button.title = item.title;
			if (item.current) button.setAttribute('aria-current', 'true');
			const label = document.createElement('span');
			label.className = 'fmg-menu-label';
			label.textContent = item.label;
			button.append(label);
			const icon = document.createElement('span');
			icon.className = 'fmg-menu-icon';
			if (item.account) {
				icon.append(
					image(
						mediaUrl(item.account.accountKey, 'avatars', item.account.user.id, item.account.user.avatar, 32),
						acronym(accountName(item.account)).slice(0, 1),
					),
				);
			} else if (item.icon) {
				icon.innerHTML = item.icon;
			}
			button.append(icon);
			button.disabled = Boolean(item.disabled);
			button.addEventListener('click', () => {
				closeMenu();
				item.action?.();
			});
			menu.append(button);
		}
	});
	document.body.append(menu);
	const box = menu.getBoundingClientRect();
	menu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - box.width - 4))}px`;
	menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - box.height - 4))}px`;
	state.menu = menu;
}

function closeMenu() {
	state.menu?.remove();
	state.menu = null;
}

document.addEventListener('contextmenu', onContextMenu, true);
document.addEventListener(
	'pointerdown',
	(event) => {
		if (state.menu && !state.menu.contains(event.target)) closeMenu();
	},
	true,
);
document.addEventListener('keydown', (event) => {
	if (event.key === 'Escape') closeMenu();
});
window.addEventListener('blur', closeMenu);
window.addEventListener('resize', closeMenu);
document.addEventListener('wheel', closeMenu, {passive: true, capture: true});

function host(list, name) {
	let node = list.querySelector(`:scope > .fmg-host[data-fmg="${name}"]`);
	if (!node) {
		node = document.createElement('div');
		node.className = 'fmg-host';
		node.dataset.fmg = name;
		node.setAttribute('role', 'presentation');
	}
	return node;
}

function place(list, node, before) {
	if (before) {
		if (node.nextElementSibling !== before || node.parentElement !== list) list.insertBefore(node, before);
	} else if (node.parentElement !== list || node !== list.lastElementChild) {
		list.append(node);
	}
}

// --- Lazy update -------------------------------------------------------------
// When the active account changes, the app empties its guild list and fills it
// again. To avoid any flicker, the plugin never rebuilds what has not changed:
// - every group element is kept and reused (its images are not loaded again);
// - every account keeps its last known guild list, so its group stays filled
//   while the app is between two accounts;
// - the app's own rows are attributed to the account they belong to, not to the
//   account the app says is active (the two differ for a moment).

/**
 * The guilds to show for an account: the cache, or else what was last seen.
 * When the app has already shown this account's guilds itself, its order wins,
 * so a group never changes order when it passes from the app's rows to the plugin's.
 */
function guildsOf(account) {
	const guilds = account.guilds.length > 0 ? account.guilds : (state.known.get(account.accountKey) ?? []);
	const seen = state.nativeOrder.get(account.accountKey);
	if (!seen || !guilds.every((guild) => seen.includes(guild.id))) return guilds;
	return guilds.slice().sort((a, b) => seen.indexOf(a.id) - seen.indexOf(b.id));
}

/** Reads the app's own guild rows (id, name, icon address). */
function readNativeGuilds(nativeRows) {
	const guilds = [];
	for (const row of nativeRows) {
		for (const node of row.querySelectorAll('[data-guild-id]')) {
			const icon = node.querySelector('[data-flx$="guild-icon"]');
			const match = /url\("?([^")]+)"?\)/.exec(icon?.style?.backgroundImage ?? '');
			guilds.push({
				id: node.getAttribute('data-guild-id'),
				name: node.getAttribute('aria-label') || '?',
				icon: null,
				iconUrl: match ? match[1] : null,
			});
		}
	}
	return guilds;
}

/** The account the app's own rows belong to: the one that knows most of these guilds. */
function nativeOwner(nativeGuilds, accounts, active) {
	if (nativeGuilds.length === 0) return null;
	let best = null;
	let bestScore = 0;
	for (const account of accounts) {
		const ids = new Set(guildsOf(account).map((guild) => guild.id));
		const score = nativeGuilds.filter((guild) => ids.has(guild.id)).length;
		if (score > bestScore || (score === bestScore && score > 0 && account.accountKey === active)) {
			best = account.accountKey;
			bestScore = score;
		}
	}
	return best ?? active;
}

/**
 * Remembers the order of the app's own rows for an account, but only once this
 * order has stayed the same for a moment: a temporary order is never kept.
 */
function rememberNativeOrder(owner, nativeGuilds) {
	const text = owner == null ? null : `${owner}\n${nativeGuilds.map((guild) => guild.id).join(',')}`;
	if (text == null) {
		state.orderCandidate = null;
		return;
	}
	const now = Date.now();
	if (state.orderCandidate?.text !== text) {
		state.orderCandidate = {text, since: now};
		setTimeout(schedule, ORDER_SETTLE_MS + 50);
		return;
	}
	if (now - state.orderCandidate.since >= ORDER_SETTLE_MS) {
		state.nativeOrder.set(owner, nativeGuilds.map((guild) => guild.id));
	}
}

/** Returns the kept element for this key, or builds it when its content changed. */
function reuse(key, signature, build) {
	const kept = state.elements.get(key);
	if (kept && kept.signature === signature) return kept.node;
	const node = build();
	state.elements.set(key, {signature, node});
	return node;
}

function setChildren(parent, nodes) {
	const current = parent.children;
	if (current.length === nodes.length && nodes.every((node, index) => current[index] === node)) return;
	parent.replaceChildren(...nodes);
}

/** The parts outside the guild column: cheap, drawn on their own when only they changed. */
function renderOthers() {
	state.scheduledOthers = false;
	for (const draw of [renderDmList, renderHeaderAccount, renderAddFriendAccount, renderFriendsView]) {
		try {
			draw();
		} catch (error) {
			console.warn('[fluxer-multiguild] render failed', error);
		}
	}
}

function scheduleOthers() {
	if (state.scheduled || state.scheduledOthers) return;
	state.scheduledOthers = true;
	setTimeout(renderOthers, 30);
}

function render() {
	state.scheduled = false;
	if (state.dragKey) return;
	renderOthers();
	const list = document.querySelector(LIST_SELECTOR);
	if (!list) return;
	if (state.settingsLoaded && appIsLive(list)) ensureInternals();
	else if (!state.internalsRequested) setTimeout(schedule, 1000);
	try {
		const active = activeAccountKey();
		const order = accountOrder();
		if (state.settingsLoaded) freezeOrder(order);
		const rank = (account) => {
			const index = order.indexOf(account.accountKey);
			return index < 0 ? order.length : index;
		};
		const sorted = state.accounts.slice().sort((a, b) => rank(a) - rank(b));

		wireDrop(list);
		const ours = ['fmg-host', 'fmg-frame', 'fmg-loader', 'fmg-ghost', 'fmg-drop-bar'];
		const rows = Array.from(list.children).filter((row) => !ours.some((name) => row.classList.contains(name)));
		const nativeRows = rows.filter((row) => row.querySelector(NATIVE_GUILD_ROW_SELECTOR));
		const bottomRow = rows.find((row) => row.querySelector(BOTTOM_ROW_SELECTOR)) ?? null;

		const nativeGuilds = readNativeGuilds(nativeRows);
		const owner = nativeRows.length > 0 ? nativeOwner(nativeGuilds, sorted, active) : null;
		// While the app passes from one account to another, it shows its rows in a
		// temporary order. During that time the app's rows are hidden and every
		// account, the active one included, is shown as a plugin group.
		const moving = state.switching != null || (owner != null && active != null && owner !== active);
		rememberNativeOrder(moving ? null : owner, nativeGuilds);
		for (const account of sorted) {
			if (account.accountKey === owner) {
				if (!moving && account.guilds.length === 0 && nativeGuilds.length > 0) state.known.set(owner, nativeGuilds);
			} else if (account.guilds.length > 0) {
				state.known.set(account.accountKey, account.guilds);
			}
		}
		const shownOwner = moving ? null : owner;
		if (moving) list.dataset.fmgMoving = '';
		else delete list.dataset.fmgMoving;
		if (shownOwner) list.dataset.fmgOwner = shownOwner;
		else delete list.dataset.fmgOwner;

		// A hidden account keeps no group, except the active one: its rows are the app's.
		const visible = sorted.filter((account) => account.accountKey === shownOwner || !isHidden(account.accountKey));
		let groups = visible.filter((account) => account.accountKey === shownOwner || guildsOf(account).length > 0);
		if (groups.length < 2) groups = [];
		const ownerIndex = groups.findIndex((account) => account.accountKey === shownOwner);
		const before = ownerIndex < 0 ? groups : groups.slice(0, ownerIndex);
		const after = ownerIndex < 0 ? [] : groups.slice(ownerIndex + 1);
		const ownerAccount = ownerIndex < 0 ? null : groups[ownerIndex];

		const ready = Boolean(state.internals);
		const describe = (account) =>
			JSON.stringify([
				ready,
				mediaEndpoint(account.accountKey),
				account.user.avatar,
				guildsOf(account).map((guild) => {
					const activity = state.activity.get(`${account.accountKey}\n${guild.id}`);
					return [guild.id, guild.name, guild.icon, guild.iconUrl, activity?.mentions ?? 0, Boolean(activity?.unread)];
				}),
			]);
		const sectionOf = (account) => reuse(`section\n${account.accountKey}`, describe(account), () => section(account));
		const beforeNodes = before.map(sectionOf);
		const afterNodes = after.map(sectionOf);
		let ownerHead = null;
		if (ownerAccount) {
			const signature = JSON.stringify([mediaEndpoint(ownerAccount.accountKey), ownerAccount.user.avatar]);
			ownerHead = reuse(`head\n${ownerAccount.accountKey}`, signature, () => {
				const head = accountHead(ownerAccount);
				head.classList.add('fmg-active-head');
				makeDraggable(head, ownerAccount, () => ownerPicture(document.querySelector(LIST_SELECTOR), head));
				return head;
			});
		}

		const top = host(list, 'before');
		const bottom = host(list, 'after');
		setChildren(top, ownerHead ? [...beforeNodes, ownerHead] : beforeNodes);
		setChildren(bottom, afterNodes);
		place(list, top, (ownerAccount ? nativeRows[0] : null) ?? bottomRow);
		place(list, bottom, bottomRow);

		// Direct messages of the other accounts with something new: under the app's
		// own ones, above the line that separates them from the guilds.
		const dmAccount = (dm) => state.accounts.find((account) => account.accountKey === dm.accountKey);
		const dms = state.dms.filter((dm) => state.options.showDmStack && dm.accountKey !== active && dm.accountKey !== shownOwner && !isHidden(dm.accountKey) && dmAccount(dm));
		const dmNodes = dms.map((dm) => {
			const account = dmAccount(dm);
			const signature = JSON.stringify([
				ready,
				mediaEndpoint(account.accountKey),
				account.user.avatar,
				dm.name,
				dm.recipients.map((user) => [user?.id, user?.avatar, user?.globalName, user?.username]),
				dm.mentions,
			]);
			return reuse(`dm\n${dmKey(dm)}`, signature, () => dmButton(account, dm));
		});
		const dmHost = host(list, 'dms');
		setChildren(dmHost, dmNodes);
		const isRow = (selector) => (row) => row.matches(selector) || row.querySelector(selector);
		const divider = rows.find(isRow(DIVIDER_ROW_SELECTOR));
		const lastDmRow = rows.filter(isRow(NATIVE_DM_ROW_SELECTOR)).pop();
		place(list, dmHost, divider ?? lastDmRow?.nextElementSibling ?? top);

		// The last group needs a smaller space under it when no app row follows.
		const tail = afterNodes.length > 0 ? afterNodes[afterNodes.length - 1] : ownerAccount ? null : beforeNodes[beforeNodes.length - 1];
		for (const node of [...beforeNodes, ...afterNodes]) node.classList.toggle('fmg-tail', node === tail);
		// The clicked guild shows a loader (a circle with a pie that fills) while the
		// app changes account. The loader is one element kept for the whole switch
		// and laid over the guild: the guild buttons can be rebuilt during the
		// switch, and a loader inside them would start again each time.
		let target = null;
		for (const button of list.querySelectorAll('.fmg-guild')) {
			const pending = button.dataset.fmgKey === state.switching;
			button.classList.toggle('fmg-pending', pending);
			if (pending) target = button;
		}
		if (state.switching == null) {
			state.loader?.remove();
			state.loader = null;
		} else {
			if (!state.loader) {
				// The pie is made of two half discs that only rotate. The browser runs
				// rotations on its own thread, so the pie stays fluid while the app is
				// busy changing account (anything driven by a script would stutter).
				const loader = document.createElement('span');
				loader.className = 'fmg-loader';
				loader.setAttribute('aria-hidden', 'true');
				loader.innerHTML =
					'<span class="fmg-pie"><span class="fmg-half fmg-half-right"><i></i></span><span class="fmg-half fmg-half-left"><i></i></span></span>';
				// The pie fills fast, then slower, over about twice the usual switch time.
				loader.style.setProperty('--fmg-duration', `${Math.round(state.switchMs * LOADER_STRETCH)}ms`);
				state.loader = loader;
			}
			const loader = state.loader;
			if (loader.parentElement !== list) {
				// Attached again (the app replaced its list): continue from where it was.
				loader.style.setProperty('--fmg-delay', `-${Math.round(performance.now() - state.switchStartedAt)}ms`);
				list.append(loader);
			}
			if (target) {
				const box = target.getBoundingClientRect();
				const origin = list.getBoundingClientRect();
				const top = `${Math.round(box.top - origin.top + box.height / 2)}px`;
				const left = `${Math.round(box.left - origin.left + box.width / 2)}px`;
				if (loader.style.top !== top) loader.style.top = top;
				if (loader.style.left !== left) loader.style.left = left;
			}
		}

		let frame = list.querySelector(':scope > .fmg-frame');
		if (ownerAccount && ownerHead) {
			if (!frame) {
				frame = state.frame ?? document.createElement('div');
				frame.className = 'fmg-frame';
				frame.setAttribute('aria-hidden', 'true');
				state.frame = frame;
				list.append(frame);
			}
			// Each native row already has its own vertical padding around the icon.
			const inner = (row) => row.querySelector(NATIVE_GUILD_ROW_SELECTOR) ?? row;
			const origin = list.getBoundingClientRect().top;
			const topEdge = ownerHead.getBoundingClientRect().top - origin;
			const bottomEdge = inner(nativeRows[nativeRows.length - 1]).getBoundingClientRect().bottom - origin;
			const frameTop = `${Math.round(topEdge)}px`;
			const frameHeight = `${Math.round(bottomEdge - topEdge)}px`;
			if (frame.style.top !== frameTop) frame.style.top = frameTop;
			if (frame.style.height !== frameHeight) frame.style.height = frameHeight;
		} else if (frame) {
			frame.remove();
		}
	} catch (error) {
		console.warn('[fluxer-multiguild] render failed', error);
	} finally {
		// Drop the records of the plugin's own changes, so they do not start another pass.
		observer.takeRecords();
	}
}

function schedule() {
	if (state.scheduled) return;
	state.scheduled = true;
	// A timer, not requestAnimationFrame: frames stop while the window is hidden.
	setTimeout(render, 30);
}

// --- Wiring ---

// Mutation callbacks run before the next paint: rendering here, not on a timer,
// means the user never sees the column between two states.
// Changes of the guild column redraw everything at once; changes of the other
// places the extension fills (direct message list, title bar, friends view)
// only redraw those. The extension's own elements (class "fmg-…") never count.
const OWN = '[class*="fmg-"]';
const OTHERS = `${DM_LIST_SELECTOR}, ${TITLEBAR_SELECTOR}, ${ADD_FRIEND_TITLE_SELECTOR}, ${FRIENDS_VIEW_SELECTOR}`;
function touches(mutation, inside, appears) {
	const target = mutation.target;
	if (!(target instanceof Element) || target.closest(OWN)) return false;
	if (target.closest(inside)) return true;
	for (const node of mutation.addedNodes) {
		if (node instanceof Element && !node.matches(OWN) && (node.matches(appears) || node.querySelector(appears))) return true;
	}
	return false;
}
const touchesColumn = (mutation) => touches(mutation, COLUMN_SELECTOR, LIST_SELECTOR);
const touchesOthers = (mutation) => touches(mutation, OTHERS, OTHERS);
const observer = new MutationObserver((mutations) => {
	if (mutations.some(touchesColumn)) render();
	else if (mutations.some(touchesOthers)) scheduleOthers();
});
// The friends search box narrows our sections like the app's own list.
document.addEventListener(
	'input',
	(event) => {
		if (event.target instanceof Element && event.target.matches(FRIENDS_SEARCH_INPUT_SELECTOR)) scheduleOthers();
	},
	true,
);
observer.observe(document.documentElement, {childList: true, subtree: true});
new ResizeObserver(schedule).observe(document.documentElement);

const LIVE_WAIT_MS = 30000;

/** True when the app itself (React) has drawn the guild column, not a static boot frame. */
function appIsLive(list) {
	if (Object.keys(list).some((key) => key.startsWith('__react'))) return true;
	state.listSeenAt ??= Date.now();
	return Date.now() - state.listSeenAt > LIVE_WAIT_MS;
}

function ensureInternals() {
	if (state.internalsRequested) return;
	state.internalsRequested = true;
	if (state.skipInternals) {
		state.internalsError = 'skipped once: the previous start did not finish';
		console.warn('[fluxer-multiguild] app internals skipped for this start; groups are read-only until the next start');
		return;
	}
	setTimeout(() => {
		// The main-process side notes that loading has begun. If the app does not
		// survive it, the next start skips this step, so the app always starts.
		fluxing.risky('start');
		loadInternals()
			.then((internals) => {
				fluxing.risky('done');
				state.internals = internals;
				schedule();
			})
			.catch((error) => {
				fluxing.risky('done');
				state.internalsError = String(error?.message ?? error);
				console.warn('[fluxer-multiguild] app internals unavailable, sections are read-only:', state.internalsError);
				schedule();
			});
	}, INTERNALS_DELAY_MS);
}

try {
	window.electron?.accountEngine?.onEvent?.((event) => {
		if (event?.type === 'summaries' || event?.type === 'channel-read') refreshActivity();
	});
} catch {}

window.__fluxerMultiguild = {
	version: 1,
	state,
	update(accounts, settings) {
		state.accounts = Array.isArray(accounts) ? accounts : [];
		if (!state.settingsLoaded && settings) {
			state.settingsLoaded = true;
			if (Array.isArray(settings.order)) state.order = settings.order.filter((key) => typeof key === 'string');
			if (Array.isArray(settings.hidden)) state.hidden = settings.hidden.filter((key) => typeof key === 'string');
			if (settings.options && typeof settings.options === 'object') {
				for (const name of Object.keys(state.options)) state.options[name] = settings.options[name] !== false;
			}
			state.skipInternals = settings.skipInternals === true || fluxing.skipRisky;
		}
		schedule();
		refreshActivity();
	},
};

// --- The extension's page in Settings > Extensions ---

function setOption(name, value) {
	state.options[name] = value;
	// Every group is drawn again with the new option.
	state.elements.clear();
	saveSettings();
	schedule();
}

fluxing.registerSettings((container, ui) => {
	const accounts = ui.section(say('Comptes', 'Accounts'), say('Un compte masqué n\'a plus de groupe dans la colonne des serveurs, et ses messages privés n\'y apparaissent plus. Le compte actif reste toujours affiché.', 'A hidden account has no group in the guild column any more, and its direct messages no longer appear there. The active account is always shown.'));
	const active = activeAccountKey();
	for (const account of state.accounts.slice().sort((a, b) => accountOrder().indexOf(a.accountKey) - accountOrder().indexOf(b.accountKey))) {
		const row = ui.switchRow({
			label: accountName(account),
			description: instanceHost(account.accountKey),
			checked: !isHidden(account.accountKey) || account.accountKey === active,
			disabled: account.accountKey === active,
			onChange: (shown) => setHidden(account.accountKey, !shown),
		});
		const picture = image(mediaUrl(account.accountKey, 'avatars', account.user.id, account.user.avatar, 64), acronym(accountName(account)).slice(0, 2));
		picture.classList.add('fmg-settings-picture');
		row.prepend(picture);
		accounts.content.append(row);
	}
	if (state.accounts.length === 0) accounts.content.append(ui.note(say('Aucun compte trouvé dans le cache de Fluxer.', 'No account found in the Fluxer cache.')));
	container.append(accounts.element);

	const display = ui.section(say('Affichage', 'Display'));
	display.content.append(
		ui.switchRow({
			label: say('Messages privés des autres comptes', 'Direct messages of the other accounts'),
			description: say('En haut de la colonne des serveurs, les messages privés non lus des autres comptes, avec la photo du compte en bas à gauche.', 'At the top of the guild column, the unread direct messages of the other accounts, with the account picture at the bottom left.'),
			checked: state.options.showDmStack,
			onChange: (value) => setOption('showDmStack', value),
		}),
		ui.switchRow({
			label: say('Messages privés dans la liste', 'Direct messages in the list'),
			description: say('Sur la page d\'accueil, les messages privés de tous les comptes dans une seule liste, triés par dernier message.', 'On the home page, the direct messages of every account in one list, sorted by last message.'),
			checked: state.options.mergeDmList,
			onChange: (value) => setOption('mergeDmList', value),
		}),
		ui.switchRow({
			label: say('Compte actif dans la barre de titre', 'Active account in the title bar'),
			description: say('En haut à gauche, à côté du nom de l\'instance : le @pseudo du compte avec lequel vous lisez.', 'At the top left, next to the instance name: the @name of the account you are reading with.'),
			checked: state.options.showHeaderAccount,
			onChange: (value) => setOption('showHeaderAccount', value),
		}),
		ui.switchRow({
			label: say('Pastilles de mentions et de non-lus', 'Mention and unread badges'),
			description: say('Le nombre de mentions et le point des messages non lus sur les serveurs des autres comptes.', 'The mention count and the unread mark on the guilds of the other accounts.'),
			checked: state.options.showBadges,
			onChange: (value) => setOption('showBadges', value),
		}),
	);
	container.append(display.element);

	const checks = ui.section(say('Diagnostic', 'Diagnostics'));
	const label = {ok: say('ok', 'ok'), fail: say('problème', 'problem'), note: say('info', 'note')};
	checks.content.append(
		ui.row(say('Fonctions internes de Fluxer', 'Fluxer internals'), state.internals ? say('trouvées', 'found') : state.internalsError ?? say('en attente', 'waiting'), state.internals ? 'ok' : state.internalsError ? 'error' : undefined),
	);
	const results = el('div', 'fmg-settings-checks');
	results.append(ui.note(say('Vérification…', 'Checking…')));
	checks.content.append(results);
	fluxing
		.request('diagnostics')
		.then((list) => {
			results.replaceChildren(...list.map((item) => ui.row(label[item.status] ?? item.status, item.text, item.status === 'ok' ? 'ok' : item.status === 'fail' ? 'error' : undefined)));
		})
		.catch((error) => results.replaceChildren(ui.note(String(error.message), 'error')));
	container.append(checks.element);
});

function el(tag, className) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	return node;
}
