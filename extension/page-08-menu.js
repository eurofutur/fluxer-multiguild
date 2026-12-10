// fluxer-multiguild, page side: the right-click menu (hide and show accounts).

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
