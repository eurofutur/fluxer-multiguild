// fluxer-multiguild, page side: the question asked before a call is cut.

// The app hangs up by itself each time it changes account, and its connection
// to the instance then goes to the other account. The call cannot be kept, so
// the user decides.

/** The call in progress (or being connected) on the active account, or null. */
function currentCall() {
	try {
		const {voice, channels, guilds} = state.internals ?? {};
		if (!voice || !(voice.connected || voice.connecting || voice.reconnecting)) return null;
		let channel = null;
		let guild = null;
		try {
			channel = voice.guildId ? (channels?.getChannel(voice.channelId)?.name ?? null) : null;
			guild = voice.guildId ? (guilds?.getGuild(voice.guildId)?.name ?? null) : null;
		} catch {}
		return {channel, guild, isPrivate: !voice.guildId};
	} catch {
		return null;
	}
}

/** Where the call takes place, in words: "General, My guild". */
function callPlace(call) {
	if (call.isPrivate) return say('Appel privé', 'Private call');
	return [call.channel, call.guild].filter(Boolean).join(', ') || say('Salon vocal', 'Voice channel');
}

/** A window in the centre of the screen: stay in the call (the default), or leave it and go on. */
function askLeaveCall(call, leave) {
	const owner = state.accounts.find((item) => item.accountKey === activeAccountKey());
	const dialog = document.createElement('dialog');
	dialog.className = 'fmg-call';
	const title = document.createElement('h3');
	title.id = 'fmg-call-title';
	title.textContent = say('Poursuivre ?', 'Continue?');
	dialog.setAttribute('aria-labelledby', title.id);
	const place = document.createElement('div');
	place.className = 'fmg-call-place';
	const where = document.createElement('strong');
	where.textContent = callPlace(call);
	place.append(where);
	if (owner) {
		const on = document.createElement('span');
		on.textContent = accountLabel(owner);
		place.append(on);
	}
	const text = document.createElement('p');
	text.textContent = say('Fluxer raccroche automatiquement les appels quand le compte change.', 'Fluxer automatically hangs up calls when the account changes.');
	const buttons = document.createElement('div');
	buttons.className = 'fmg-call-buttons';
	const button = (label, className, value) => {
		const node = document.createElement('button');
		node.type = 'button';
		node.className = className;
		node.textContent = label;
		node.addEventListener('click', () => dialog.close(value));
		return node;
	};
	const stay = button(say('Rester dans l\'appel', 'Stay in the call'), 'fmg-call-stay', 'stay');
	stay.autofocus = true;
	buttons.append(button(say('Raccrocher et continuer', 'Hang up and continue'), 'fmg-call-leave', 'leave'), stay);
	dialog.append(title, place, text, buttons);
	// A click outside the window stays in the call, like Escape.
	dialog.addEventListener('click', (event) => {
		if (event.target !== dialog) return;
		const box = dialog.getBoundingClientRect();
		if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close('stay');
	});
	dialog.addEventListener('close', () => {
		dialog.remove();
		state.callDialog = null;
		if (dialog.returnValue === 'leave') leave();
	});
	state.callDialog = dialog;
	document.body.append(dialog);
	dialog.showModal();
}
