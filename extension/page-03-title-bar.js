// fluxer-multiguild, page side: the active account in the title bar.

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
