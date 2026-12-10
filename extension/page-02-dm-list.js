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
