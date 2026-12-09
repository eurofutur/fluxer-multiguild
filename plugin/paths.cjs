'use strict';
// fluxer-multiguild: where the plugin keeps its files, per operating system.
// The shim (shim/index.js) has its own copy of pluginDir: keep them the same.

const os = require('node:os');
const path = require('node:path');

/** Windows: everything lives in %LOCALAPPDATA%\fluxer-multiguild. */
function windowsHome(env) {
	return path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'fluxer-multiguild');
}

/** The directory that holds main.cjs, cache.cjs, renderer.js, style.css. */
function pluginDir(platform = process.platform, env = process.env) {
	if (platform === 'win32') return windowsHome(env);
	return path.join(env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'fluxer-multiguild');
}

/** The directory of the log files. */
function logDir(platform = process.platform, env = process.env) {
	if (platform === 'win32') return path.join(windowsHome(env), 'logs');
	return path.join(env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'fluxer-multiguild');
}

/** The directory in which each Fluxer build keeps its profile directory. */
function profileParent(platform = process.platform, env = process.env) {
	if (platform === 'win32') return env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
	return env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
}

module.exports = {pluginDir, logDir, profileParent};
