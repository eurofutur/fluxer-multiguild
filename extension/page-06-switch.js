// fluxer-multiguild, page side: pictures, the waiting screen, switching account.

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

/** The app keeps a user's personal notes in a conversation that has the user's own id. */
function openNotes(account) {
	if (!state.internals) return;
	const route = state.internals.routes.dmChannel(account.user.id);
	openRoute(account, `${account.accountKey}\n@me\nnotes`, route, route);
}

/**
 * Opens a page of another account. To the user: the page fades out, the clicked
 * icon shows a loader, and the new page fades in once it is loaded. The pages
 * that the app shows in between (it passes through other guilds) stay hidden.
 * The app hangs up when it changes account: during a call, the user is asked first.
 */
function openRoute(account, token, route, path, then) {
	if (!state.internals || state.switching || state.callDialog) return;
	const call = state.options.confirmLeaveCall ? currentCall() : null;
	if (call) askLeaveCall(call, () => switchTo(account, token, route, path, then));
	else switchTo(account, token, route, path, then);
}

function switchTo(account, token, route, path, then) {
	if (state.switching) return;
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
