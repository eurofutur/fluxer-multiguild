// fluxer-multiguild, page side: drawing the guild column without flicker.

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
	for (const draw of [renderNotes, renderDmList, renderHeaderAccount, renderAddFriendAccount, renderFriendsView]) {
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
