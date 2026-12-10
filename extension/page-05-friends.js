// fluxer-multiguild, page side: the friends view (Online, All, Pending) and its account filter.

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
const FRIEND_NAME_SELECTOR = '[data-flx="channel.friends.friend-list-item.friend-name"]';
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
	nameRow.append(nameText, onLabel(account));
	if (entry.user.username && entry.user.username !== name) {
		const tag = document.createElement('span');
		tag.className = friendClass('friendTag');
		tag.textContent = entry.user.username;
		nameRow.append(tag);
	}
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
		// Right after the name: the app's own tag that follows it is invisible until hover but keeps its room.
		for (const row of container.querySelectorAll(FRIEND_NAME_ROW_SELECTOR)) {
			if (!row.querySelector(':scope > .fmg-on')) (row.querySelector(FRIEND_NAME_SELECTOR) ?? row.lastElementChild)?.after(onLabel(account));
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
