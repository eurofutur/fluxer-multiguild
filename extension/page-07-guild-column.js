// fluxer-multiguild, page side: the guild column (direct messages at the top, groups, dragging).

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
