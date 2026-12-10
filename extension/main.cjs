'use strict';
// fluxer-multiguild, main-process side. A Fluxing extension; unofficial, not
// affiliated with Fluxer. It reads the app's local account cache (read-only)
// and sends it to the page. It makes no network request.

const fs = require('node:fs');
const {CACHE_FILE, readAccounts} = require('./cache.cjs');
const {diagnose} = require('./diagnostics.cjs');

const DEBOUNCE_MS = 1500;
const OPTIONS = ['showDmStack', 'mergeDmList', 'showBadges', 'showHeaderAccount'];

/** Keeps only what the extension stores: group order, hidden accounts, display options. */
function cleanSettings(value) {
	const keys = (list) => (Array.isArray(list) ? list : []).filter((key) => typeof key === 'string' && key.length <= 512).slice(0, 200);
	const options = {};
	for (const name of OPTIONS) options[name] = value?.options?.[name] !== false;
	return {order: keys(value?.order), hidden: keys(value?.hidden), options};
}

function start(ctx) {
	let lastPayload = null;
	let lastError = null;
	let timer = null;
	let watcher = null;

	const readSettings = () => cleanSettings(ctx.settings.read());
	ctx.handle('save', (value) => {
		ctx.settings.write(cleanSettings(value));
		return true;
	});
	ctx.handle('diagnostics', () => diagnose(ctx.profileDir));

	const readPayload = () => {
		try {
			const payload = JSON.stringify(readAccounts(ctx.profileDir));
			lastError = null;
			return payload;
		} catch (error) {
			const text = String(error?.message ?? error);
			if (text !== lastError) ctx.log(`cache unreadable, extension idle: ${text}`);
			lastError = text;
			return '[]';
		}
	};

	const push = (webContents, payload) => {
		const settings = JSON.stringify({...readSettings(), skipInternals: ctx.skipRisky});
		ctx.push(webContents, `window.__fluxerMultiguild && window.__fluxerMultiguild.update(${payload}, ${settings});`);
	};

	const refresh = () => {
		const payload = readPayload();
		if (payload === lastPayload) return;
		lastPayload = payload;
		for (const webContents of ctx.pages()) push(webContents, payload);
	};

	const watch = () => {
		if (watcher) return;
		try {
			watcher = fs.watch(ctx.profileDir, (_event, name) => {
				if (!name || !String(name).startsWith(CACHE_FILE)) return;
				clearTimeout(timer);
				timer = setTimeout(refresh, DEBOUNCE_MS);
			});
			watcher.on('error', () => {
				watcher = null;
			});
		} catch (error) {
			ctx.log(`cannot watch the cache: ${error?.message ?? error}`);
		}
	};

	ctx.onPage((webContents) => {
		watch();
		lastPayload = readPayload();
		push(webContents, lastPayload);
	});
}

module.exports = {start, cleanSettings};
