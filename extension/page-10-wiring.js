// fluxer-multiguild, page side: observers, app internals loading, the window API.

// --- Wiring ---

// Mutation callbacks run before the next paint: rendering here, not on a timer,
// means the user never sees the column between two states.
// Changes of the guild column redraw everything at once; changes of the other
// places the extension fills (direct message list, title bar, friends view)
// only redraw those. The extension's own elements (class "fmg-…") never count.
const OWN = '[class*="fmg-"]';
const OTHERS = `${HOME_LIST_SELECTOR}, ${DM_LIST_SELECTOR}, ${TITLEBAR_SELECTOR}, ${ADD_FRIEND_TITLE_SELECTOR}, ${FRIENDS_VIEW_SELECTOR}`;
function touches(mutation, inside, appears) {
	const target = mutation.target;
	if (!(target instanceof Element) || target.closest(OWN)) return false;
	if (target.closest(inside)) return true;
	for (const node of mutation.addedNodes) {
		if (node instanceof Element && !node.matches(OWN) && (node.matches(appears) || node.querySelector(appears))) return true;
	}
	return false;
}
const touchesColumn = (mutation) => touches(mutation, COLUMN_SELECTOR, LIST_SELECTOR);
const touchesOthers = (mutation) => touches(mutation, OTHERS, OTHERS);
const observer = new MutationObserver((mutations) => {
	if (mutations.some(touchesColumn)) render();
	else if (mutations.some(touchesOthers)) scheduleOthers();
});
// The friends search box narrows our sections like the app's own list.
document.addEventListener(
	'input',
	(event) => {
		if (event.target instanceof Element && event.target.matches(FRIENDS_SEARCH_INPUT_SELECTOR)) scheduleOthers();
	},
	true,
);
observer.observe(document.documentElement, {childList: true, subtree: true});
new ResizeObserver(schedule).observe(document.documentElement);

const LIVE_WAIT_MS = 30000;

/** True when the app itself (React) has drawn the guild column, not a static boot frame. */
function appIsLive(list) {
	if (Object.keys(list).some((key) => key.startsWith('__react'))) return true;
	state.listSeenAt ??= Date.now();
	return Date.now() - state.listSeenAt > LIVE_WAIT_MS;
}

function ensureInternals() {
	if (state.internalsRequested) return;
	state.internalsRequested = true;
	if (state.skipInternals) {
		state.internalsError = 'skipped once: the previous start did not finish';
		console.warn('[fluxer-multiguild] app internals skipped for this start; groups are read-only until the next start');
		return;
	}
	setTimeout(() => {
		// Fluxing notes that loading has begun. If the app does not
		// survive it, the next start skips this step, so the app always starts.
		fluxing.risky('start');
		loadInternals()
			.then((internals) => {
				fluxing.risky('done');
				state.internals = internals;
				schedule();
			})
			.catch((error) => {
				fluxing.risky('done');
				state.internalsError = String(error?.message ?? error);
				console.warn('[fluxer-multiguild] app internals unavailable, sections are read-only:', state.internalsError);
				schedule();
			});
	}, INTERNALS_DELAY_MS);
}

try {
	window.electron?.accountEngine?.onEvent?.((event) => {
		if (event?.type === 'summaries' || event?.type === 'channel-read') refreshActivity();
	});
} catch {}

window.__fluxerMultiguild = {version: 1, state};

const MAX_KEYS = 200;
const MAX_KEY_LENGTH = 512;

/** Takes the saved settings: only what the extension stores, each value checked. */
function applySettings(saved) {
	const keys = (list) => (Array.isArray(list) ? list : []).filter((key) => typeof key === 'string' && key.length <= MAX_KEY_LENGTH).slice(0, MAX_KEYS);
	state.order = keys(saved?.order);
	state.hidden = keys(saved?.hidden);
	for (const name of Object.keys(state.options)) state.options[name] = saved?.options?.[name] !== false;
	state.skipInternals = fluxing.skipRisky;
	state.settingsLoaded = true;
}

/** Takes the accounts that Fluxing read in the app's local cache. */
function applyAccounts(result) {
	state.accounts = Array.isArray(result?.accounts) ? result.accounts : [];
	state.accountsError = result?.error ?? null;
	schedule();
	refreshActivity();
}

// The settings first: drawing the groups saves their order, which must not
// replace the saved one.
fluxing.settings
	.read()
	.then((saved) => {
		applySettings(saved);
		fluxing.accounts.onChange(applyAccounts);
		return fluxing.accounts.read();
	})
	.then((result) => {
		applyAccounts(result);
		fluxing.refreshSettings();
	})
	.catch((error) => console.warn('[fluxer-multiguild] could not start:', error));
