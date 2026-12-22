// fluxer-multiguild, page side: the extension's page in Settings > Extensions.

// --- The extension's page in Settings > Extensions ---

function setOption(name, value) {
	state.options[name] = value;
	// Every group is drawn again with the new option.
	state.elements.clear();
	saveSettings();
	schedule();
}

fluxing.registerSettings((container, ui) => {
	const accounts = ui.section(say('Comptes', 'Accounts'), say('Un compte masqué n\'a plus de groupe dans la colonne des serveurs, et ses messages privés n\'y apparaissent plus. Le compte actif reste toujours affiché.', 'A hidden account has no group in the guild column any more, and its direct messages no longer appear there. The active account is always shown.'));
	const active = activeAccountKey();
	for (const account of state.accounts.slice().sort((a, b) => accountOrder().indexOf(a.accountKey) - accountOrder().indexOf(b.accountKey))) {
		const row = ui.switchRow({
			label: accountName(account),
			description: instanceHost(account.accountKey),
			checked: !isHidden(account.accountKey) || account.accountKey === active,
			disabled: account.accountKey === active,
			onChange: (shown) => setHidden(account.accountKey, !shown),
		});
		const picture = image(mediaUrl(account.accountKey, 'avatars', account.user.id, account.user.avatar, 64), acronym(accountName(account)).slice(0, 2));
		picture.classList.add('fmg-settings-picture');
		row.prepend(picture);
		accounts.content.append(row);
	}
	if (state.accounts.length === 0) accounts.content.append(ui.note(say('Aucun compte trouvé dans le cache de Fluxer.', 'No account found in the Fluxer cache.')));
	container.append(accounts.element);

	const display = ui.section(say('Affichage', 'Display'));
	display.content.append(
		ui.switchRow({
			label: say('Messages privés des autres comptes', 'Direct messages of the other accounts'),
			description: say('En haut de la colonne des serveurs, les messages privés non lus des autres comptes, avec la photo du compte en bas à gauche.', 'At the top of the guild column, the unread direct messages of the other accounts, with the account picture at the bottom left.'),
			checked: state.options.showDmStack,
			onChange: (value) => setOption('showDmStack', value),
		}),
		ui.switchRow({
			label: say('Messages privés dans la liste', 'Direct messages in the list'),
			description: say('Sur la page d\'accueil, les messages privés de tous les comptes dans une seule liste, triés par dernier message.', 'On the home page, the direct messages of every account in one list, sorted by last message.'),
			checked: state.options.mergeDmList,
			onChange: (value) => setOption('mergeDmList', value),
		}),
		ui.switchRow({
			label: say('Notes personnelles de chaque compte', 'Personal notes of every account'),
			description: say('Sur la page d\'accueil, une ligne « Notes personnelles » par compte, avec le nom du compte et de l\'instance.', 'On the home page, one "Personal notes" row per account, with the account and instance name.'),
			checked: state.options.showNotes,
			onChange: (value) => setOption('showNotes', value),
		}),
		ui.switchRow({
			label: say('Demander avant de quitter un appel', 'Ask before leaving a call'),
			description: say('Fluxer raccroche quand il change de compte. Pendant un appel, une fenêtre demande confirmation d\'abord.', 'Fluxer hangs up when it changes account. During a call, a window asks you to confirm first.'),
			checked: state.options.confirmLeaveCall,
			onChange: (value) => setOption('confirmLeaveCall', value),
		}),
		ui.switchRow({
			label: say('Compte actif dans la barre de titre', 'Active account in the title bar'),
			description: say('En haut à gauche, à côté du nom de l\'instance : le @pseudo du compte avec lequel vous lisez.', 'At the top left, next to the instance name: the @name of the account you are reading with.'),
			checked: state.options.showHeaderAccount,
			onChange: (value) => setOption('showHeaderAccount', value),
		}),
		ui.switchRow({
			label: say('Pastilles de mentions et de non-lus', 'Mention and unread badges'),
			description: say('Le nombre de mentions et le point des messages non lus sur les serveurs des autres comptes.', 'The mention count and the unread mark on the guilds of the other accounts.'),
			checked: state.options.showBadges,
			onChange: (value) => setOption('showBadges', value),
		}),
	);
	container.append(display.element);

	const checks = ui.section(say('Diagnostic', 'Diagnostics'));
	checks.content.append(
		ui.row(say('Fonctions internes de Fluxer', 'Fluxer internals'), state.internals ? say('trouvées', 'found') : state.internalsError ?? say('en attente', 'waiting'), state.internals ? 'ok' : state.internalsError ? 'error' : undefined),
		ui.row(say('Détection des appels', 'Call detection'), state.internals?.voice ? say('trouvée', 'found') : state.internals ? say('introuvable : aucun avertissement pendant un appel', 'not found: no warning during a call') : say('en attente', 'waiting'), state.internals?.voice ? 'ok' : state.internals ? 'error' : undefined),
		ui.row(say('Cache des comptes', 'Account cache'), state.accountsError ?? cacheSummary(), state.accountsError ? 'error' : 'ok'),
	);
	if (!state.accountsError && state.accounts.length < 2) checks.content.append(ui.note(say('Moins de 2 comptes : rien de plus à afficher pour l\'instant.', 'Fewer than 2 accounts: nothing extra to show yet.')));
	container.append(checks.element);
});

/** What was read, in numbers. */
function cacheSummary() {
	const count = (name) => state.accounts.reduce((sum, account) => sum + (account[name]?.length ?? 0), 0);
	const [accounts, guilds, dms, friends] = [state.accounts.length, count('guilds'), count('dms'), count('friends')];
	return say(`${accounts} compte(s), ${guilds} serveur(s), ${dms} message(s) privé(s), ${friends} ami(s)`, `${accounts} account(s), ${guilds} guild(s), ${dms} direct message(s), ${friends} friend(s)`);
}

function el(tag, className) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	return node;
}
