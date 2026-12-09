// fluxer-multiguild, page side. Unofficial, not affiliated with Fluxer.
// Runs in the app page. Draws one framed section per signed-in account in the
// guild column. It only reads; the single action it triggers is the app's own
// "switch to another account and open this route".

if (window.__fluxerMultiguild) return;

const LIST_SELECTOR = '[data-flx="app.guilds-layout.guild-list.guild-list-content"]';
const BOTTOM_ROW_SELECTOR = '[data-flx^="app.sidebar-nav.discovery-button"], [data-flx^="app.sidebar-nav.add-guild-button"]';
const NATIVE_GUILD_ROW_SELECTOR = '[data-guild-id], [data-flx*="guild-folder-item"]';
const INTERNALS_DELAY_MS = 2000;
const SOURCES = {
	commands: 'fluxer_app/src/features/search/commands/QuickSwitcherCommands.tsx',
	accounts: 'fluxer_app/src/features/auth/state/Accounts.ts',
	routes: 'fluxer_app/src/app/Routes.ts',
};

const state = {
	accounts: [],
	activity: new Map(),
	internals: null,
	internalsError: null,
	internalsRequested: false,
	switching: null,
	scheduled: false,
	rendering: false,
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
	return internals;
}

function activeAccountKey() {
	try {
		const key = state.internals?.accounts?.currentAccountKey;
		if (typeof key === 'string') return key;
	} catch {}
	return state.accounts.find((account) => account.foreground)?.accountKey ?? null;
}

function accountOrder() {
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
		const entries = Array.isArray(result) ? result : (result?.accounts ?? []);
		for (const entry of entries) {
			for (const channel of entry?.channels ?? []) {
				if (!channel?.guildId) continue;
				const key = `${entry.accountKey}\n${channel.guildId}`;
				const current = next.get(key) ?? {mentions: 0, unread: false};
				current.mentions += Number(channel.mentionCount) || 0;
				current.unread = current.unread || Boolean(channel.unread);
				next.set(key, current);
			}
		}
		state.activity = next;
		schedule();
	} catch {}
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
	const name = account.user.globalName || account.user.username || '?';
	let host = '';
	try {
		host = new URL(account.accountKey.split('::')[0]).host;
	} catch {}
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

function openGuild(account, guild) {
	if (!state.internals || state.switching) return;
	state.switching = `${account.accountKey}\n${guild.id}`;
	schedule();
	Promise.resolve()
		.then(() => state.internals.switchToOtherAccount(account.accountKey, state.internals.routes.guildChannel(guild.id)))
		.catch((error) => console.warn('[fluxer-multiguild] switch failed', error))
		.finally(() => {
			state.switching = null;
			schedule();
		});
}

function guildButton(account, guild) {
	const button = document.createElement('button');
	button.type = 'button';
	button.className = 'fmg-guild';
	const key = `${account.accountKey}\n${guild.id}`;
	if (state.switching === key) button.classList.add('fmg-pending');
	if (state.internals) {
		button.title = `${guild.name} — ${accountLabel(account)}`;
		button.addEventListener('click', () => openGuild(account, guild));
	} else {
		button.disabled = true;
		button.title = `${guild.name} — ${accountLabel(account)} (fluxer-multiguild: switching is unavailable in this Fluxer version)`;
	}
	button.setAttribute('aria-label', button.title);
	button.append(image(mediaUrl(account.accountKey, 'icons', guild.id, guild.icon, 128), acronym(guild.name)));
	const activity = state.activity.get(key);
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
	return button;
}

function section(account) {
	const box = document.createElement('div');
	box.className = 'fmg-section';
	const head = document.createElement('div');
	head.className = 'fmg-account';
	head.title = accountLabel(account);
	const name = account.user.globalName || account.user.username || '?';
	head.append(image(mediaUrl(account.accountKey, 'avatars', account.user.id, account.user.avatar, 64), acronym(name).slice(0, 2)));
	box.append(head);
	for (const guild of account.guilds) box.append(guildButton(account, guild));
	return box;
}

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

function render() {
	state.scheduled = false;
	const list = document.querySelector(LIST_SELECTOR);
	if (!list) return;
	ensureInternals();
	state.rendering = true;
	try {
		const active = activeAccountKey();
		const order = accountOrder();
		const rank = (account) => {
			const index = order.indexOf(account.accountKey);
			return index < 0 ? order.length : index;
		};
		const sorted = state.accounts.slice().sort((a, b) => rank(a) - rank(b));
		const activeRank = active == null ? -1 : order.indexOf(active);
		const others = sorted.filter((account) => account.accountKey !== active && account.guilds.length > 0);
		const before = others.filter((account) => activeRank >= 0 && rank(account) < activeRank);
		const after = others.filter((account) => !before.includes(account));

		const rows = Array.from(list.children).filter((row) => !row.classList.contains('fmg-host') && !row.classList.contains('fmg-frame'));
		const nativeRows = rows.filter((row) => row.querySelector(NATIVE_GUILD_ROW_SELECTOR));
		const bottomRow = rows.find((row) => row.querySelector(BOTTOM_ROW_SELECTOR)) ?? null;

		const top = host(list, 'before');
		const bottom = host(list, 'after');
		top.replaceChildren(...before.map(section));
		bottom.replaceChildren(...after.map(section));
		place(list, top, nativeRows[0] ?? bottomRow);
		place(list, bottom, bottomRow);

		let frame = list.querySelector(':scope > .fmg-frame');
		if (nativeRows.length > 0 && others.length > 0) {
			if (!frame) {
				frame = document.createElement('div');
				frame.className = 'fmg-frame';
				frame.setAttribute('aria-hidden', 'true');
				list.append(frame);
			}
			// Each native row already has its own vertical padding around the icon.
			const inner = (row) => row.querySelector(NATIVE_GUILD_ROW_SELECTOR) ?? row;
			const origin = list.getBoundingClientRect().top;
			const topEdge = inner(nativeRows[0]).getBoundingClientRect().top - origin;
			const bottomEdge = inner(nativeRows[nativeRows.length - 1]).getBoundingClientRect().bottom - origin;
			frame.style.top = `${Math.round(topEdge)}px`;
			frame.style.height = `${Math.round(bottomEdge - topEdge)}px`;
		} else if (frame) {
			frame.remove();
		}
	} catch (error) {
		console.warn('[fluxer-multiguild] render failed', error);
	} finally {
		state.rendering = false;
	}
}

function schedule() {
	if (state.scheduled) return;
	state.scheduled = true;
	// A timer, not requestAnimationFrame: frames stop while the window is hidden.
	setTimeout(render, 30);
}

// --- Wiring ---

const observer = new MutationObserver((mutations) => {
	if (state.rendering) return;
	for (const mutation of mutations) {
		const target = mutation.target;
		if (target instanceof Element && target.closest('.fmg-host, .fmg-frame')) continue;
		schedule();
		return;
	}
});
observer.observe(document.documentElement, {childList: true, subtree: true});
new ResizeObserver(schedule).observe(document.documentElement);

function ensureInternals() {
	if (state.internalsRequested) return;
	state.internalsRequested = true;
	setTimeout(() => {
		loadInternals()
			.then((internals) => {
				state.internals = internals;
				schedule();
			})
			.catch((error) => {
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
	update(accounts) {
		state.accounts = Array.isArray(accounts) ? accounts : [];
		schedule();
		refreshActivity();
	},
};
