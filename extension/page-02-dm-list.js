// fluxer-multiguild, page side: the other accounts' direct messages in the app's list.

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

// --- Personal notes of the other accounts, around the app's own "Personal notes" ---

const HOME_LIST_SELECTOR = '[data-flx="channel.direct-message.dm-list.scroller-content"]';
const NOTES_SELECTOR = '[data-flx="channel.direct-message.dm-list.clickable-item-content--2"]';
const FRIENDS_ITEM_SELECTOR = '[data-flx="channel.direct-message.dm-list.clickable-item-inner"]';
const NOTES_ICON =
	'<svg viewBox="0 0 256 256" width="20" height="20" fill="none" stroke="currentColor" stroke-width="18" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
	'<rect x="48" y="40" width="160" height="176" rx="12"/><path d="M88 96h80M88 136h80M88 176h40"/></svg>';

/** An instance can turn personal notes off. Unknown counts as on, as in the app. */
function hasNotes(account) {
	try {
		return state.internals?.accounts?.getAccount(account.accountKey)?.instance?.community?.personal_notes_enabled !== false;
	} catch {
		return true;
	}
}

function notesRow(account, name, icon) {
	const row = document.createElement('div');
	row.className = `${dmClass('clickableItem')} fmg-notes-row`;
	row.dataset.fmgAccount = account.accountKey;
	row.title = `${name} — ${accountLabel(account)}`;
	activate(row, () => openNotes(account));
	const content = document.createElement('div');
	content.className = `${dmClass('clickableItemContent')} fmg-notes-content`;
	const picture = document.createElement('div');
	picture.className = `${dmClass('clickableItemIcon')} fmg-notes-icon`;
	picture.innerHTML = icon;
	picture.append(accountMark(account));
	const text = document.createElement('span');
	text.className = `${dmClass('clickableItemText')} fmg-notes-text`;
	text.dataset.fmgLabel = accountLabel(account);
	text.textContent = name;
	content.append(picture, text);
	row.append(content);
	return row;
}

/**
 * One "Personal notes" row per other account. Every row, the app's included, says
 * which account it is. The app's row is the active account's: ours go above and
 * below it in the account order, so that no account moves when another one opens.
 */
function renderNotes() {
	const list = document.querySelector(HOME_LIST_SELECTOR);
	if (!list) return;
	const active = activeAccountKey();
	const content = list.querySelector(NOTES_SELECTOR);
	const text = content?.querySelector('span') ?? null;
	const name = text?.textContent || say('Notes personnelles', 'Personal notes');
	const icon = content?.querySelector('svg')?.outerHTML ?? NOTES_ICON;
	// The row of the app's list that ours go around: its notes; or else its friends item, and ours go under it.
	let anchor = content ?? list.querySelector(FRIENDS_ITEM_SELECTOR);
	while (anchor && anchor.parentElement !== list) anchor = anchor.parentElement;
	const order = accountOrder();
	const rank = (accountKey) => {
		const index = order.indexOf(accountKey);
		return index < 0 ? order.length : index;
	};
	const shown =
		state.options.showNotes && anchor
			? state.accounts
					.filter((account) => account.accountKey !== active && !isHidden(account.accountKey) && hasNotes(account))
					.sort((a, b) => rank(a.accountKey) - rank(b.accountKey))
			: [];
	const rows = shown.map((account) => {
		const signature = JSON.stringify([Boolean(state.internals), mediaEndpoint(account.accountKey), account.user.avatar, accountLabel(account), name, icon]);
		return reuse(`notes\n${account.accountKey}`, signature, () => notesRow(account, name, icon));
	});
	const owner = state.accounts.find((account) => account.accountKey === active);
	if (text) {
		if (rows.length > 0 && owner) {
			if (text.dataset.fmgLabel !== accountLabel(owner)) text.dataset.fmgLabel = accountLabel(owner);
		} else delete text.dataset.fmgLabel;
	}
	for (const node of list.querySelectorAll(':scope > .fmg-notes-row')) if (!rows.includes(node)) node.remove();
	const above = content && active != null ? shown.filter((account) => rank(account.accountKey) < rank(active)).length : 0;
	let next = anchor;
	for (const row of rows.slice(0, above).reverse()) {
		if (next.previousElementSibling !== row) next.before(row);
		next = row;
	}
	let previous = anchor;
	for (const row of rows.slice(above)) {
		if (previous.nextElementSibling !== row) previous.after(row);
		previous = row;
	}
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
