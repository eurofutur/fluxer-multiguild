'use strict';
// fluxer-multiguild, main-process side. Unofficial, not affiliated with Fluxer.
// Loaded by the shim before the original app starts. It makes no network
// request and loads no remote code.

const fs = require('node:fs');
const path = require('node:path');
const {CACHE_FILE, readAccounts} = require('./cache.cjs');
const {logDir} = require('./paths.cjs');

const APP_ORIGIN = 'fluxer-app://app/';
const DEBOUNCE_MS = 1500;
const LOG_LIMIT_BYTES = 256 * 1024;
const SETTINGS_FILE = 'fluxer-multiguild.json';
const SAVE_PREFIX = '[fluxer-multiguild:save] ';
const INTERNALS_PREFIX = '[fluxer-multiguild:internals] ';
const PENDING_FILE = 'fluxer-multiguild.loading';

/** Keeps only what the plugin stores: the order of the account groups and the hidden accounts. */
function cleanSettings(value) {
	const keys = (list) => (Array.isArray(list) ? list : []).filter((key) => typeof key === 'string' && key.length <= 512).slice(0, 200);
	return {order: keys(value?.order), hidden: keys(value?.hidden)};
}

function createLogger(appName) {
	const dir = logDir();
	const file = path.join(dir, `${appName}.log`);
	return (message) => {
		try {
			fs.mkdirSync(dir, {recursive: true});
			if (fs.existsSync(file) && fs.statSync(file).size > LOG_LIMIT_BYTES) fs.truncateSync(file, 0);
			fs.appendFileSync(file, `${new Date().toISOString()} ${message}\n`);
		} catch {}
	};
}

/**
 * Windows only. A Fluxer update replaces the whole app directory, and the shim
 * with it. When Fluxer quits, a small hidden script watches that directory for
 * two minutes and puts the shim back as soon as a new app version appears.
 */
function watchForUpdateOnQuit(app, log) {
	if (process.platform !== 'win32') return;
	const script = path.join(__dirname, 'apply.ps1');
	if (!fs.existsSync(script)) return;
	const root = path.dirname(path.dirname(process.execPath));
	app.on('will-quit', () => {
		try {
			const {spawn} = require('node:child_process');
			const child = spawn(
				'powershell.exe',
				['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script, '-Watch', '-Root', root],
				{detached: true, stdio: 'ignore', windowsHide: true},
			);
			child.unref();
		} catch (error) {
			log(`could not start the update watcher: ${error.message}`);
		}
	});
}

function start({app}) {
	const log = createLogger(app.getName());
	watchForUpdateOnQuit(app, log);
	const pages = new Set();
	const rendererSource = fs.readFileSync(path.join(__dirname, 'renderer.js'), 'utf8');
	const css = fs.readFileSync(path.join(__dirname, 'style.css'), 'utf8');
	let lastPayload = null;
	let lastError = null;
	let timer = null;
	let watcher = null;

	const settingsPath = () => path.join(app.getPath('userData'), SETTINGS_FILE);
	const readSettings = () => {
		try {
			return cleanSettings(JSON.parse(fs.readFileSync(settingsPath(), 'utf8')));
		} catch {
			return cleanSettings(null);
		}
	};
	const writeSettings = (text) => {
		try {
			const settings = cleanSettings(JSON.parse(text));
			const file = settingsPath();
			fs.writeFileSync(`${file}.tmp`, JSON.stringify(settings), {mode: 0o600});
			fs.renameSync(`${file}.tmp`, file);
		} catch (error) {
			log(`cannot save the plugin settings: ${error?.message ?? error}`);
		}
	};

	// Safety net. The page asks the app's module loader for a few app functions.
	// Asked too early, this breaks the app start. A marker file is written just
	// before and removed just after; a marker left by a previous start means that
	// start did not survive, so this start skips the step (and clears the marker).
	const pendingPath = () => path.join(app.getPath('userData'), PENDING_FILE);
	let skipInternals = null;
	const shouldSkipInternals = () => {
		if (skipInternals === null) {
			skipInternals = fs.existsSync(pendingPath());
			if (skipInternals) {
				log('the previous start stopped while loading app internals: skipped for this start');
				fs.rmSync(pendingPath(), {force: true});
			}
		}
		return skipInternals;
	};
	const onInternals = (phase) => {
		try {
			if (phase === 'start') fs.writeFileSync(pendingPath(), '');
			else fs.rmSync(pendingPath(), {force: true});
		} catch {}
	};

	const readPayload = () => {
		try {
			const payload = JSON.stringify(readAccounts(app.getPath('userData')));
			lastError = null;
			return payload;
		} catch (error) {
			const text = String(error?.message ?? error);
			if (text !== lastError) log(`cache unreadable, plugin idle: ${text}`);
			lastError = text;
			return '[]';
		}
	};

	const push = (webContents, payload) => {
		if (webContents.isDestroyed()) return;
		webContents
			.executeJavaScript(
				`window.__fluxerMultiguild && window.__fluxerMultiguild.update(${payload}, ${JSON.stringify({...readSettings(), skipInternals: shouldSkipInternals()})});`,
			)
			.catch(() => {});
	};

	const refresh = () => {
		const payload = readPayload();
		if (payload === lastPayload) return;
		lastPayload = payload;
		for (const webContents of pages) push(webContents, payload);
	};

	const watch = () => {
		if (watcher) return;
		try {
			watcher = fs.watch(app.getPath('userData'), (_event, name) => {
				if (!name || !String(name).startsWith(CACHE_FILE)) return;
				clearTimeout(timer);
				timer = setTimeout(refresh, DEBOUNCE_MS);
			});
			watcher.on('error', () => {
				watcher = null;
			});
		} catch (error) {
			log(`cannot watch the cache: ${error?.message ?? error}`);
		}
	};

	app.on('web-contents-created', (_event, webContents) => {
		webContents.on('dom-ready', () => {
			if (!webContents.getURL().startsWith(APP_ORIGIN)) return;
			webContents.insertCSS(css).catch(() => {});
			webContents
				.executeJavaScript(`(() => {${rendererSource}\n})();`)
				.then(() => {
					pages.add(webContents);
					watch();
					lastPayload = readPayload();
					push(webContents, lastPayload);
				})
				.catch((error) => log(`injection failed: ${error?.message ?? error}`));
		});
		webContents.on('console-message', (event, _level, legacyMessage) => {
			if (!pages.has(webContents)) return;
			const message = typeof event?.message === 'string' ? event.message : legacyMessage;
			if (typeof message !== 'string') return;
			if (message.startsWith(SAVE_PREFIX)) writeSettings(message.slice(SAVE_PREFIX.length));
			else if (message.startsWith(INTERNALS_PREFIX)) onInternals(message.slice(INTERNALS_PREFIX.length));
		});
		webContents.on('destroyed', () => pages.delete(webContents));
	});
	log(`started in ${app.getName()} ${app.getVersion()}`);
}

module.exports = {start};
