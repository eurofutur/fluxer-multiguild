// fluxer-multiguild, page side: "Add friend as @name" and the account menu.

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
