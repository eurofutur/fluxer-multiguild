'use strict';
// fluxer-multiguild shim. Unofficial, not affiliated with Fluxer.
// Installed as resources/app.asar; the untouched original is moved to
// resources/fluxer-multiguild/app.asar (same file name, so the app's own
// "app.asar" -> "app.asar.unpacked" path logic keeps working through a link).
// It restores the original app identity, loads the user's plugin (if any),
// then starts the original app. Any plugin failure leaves the app unmodified.
const { app } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const MARKER = 'fluxer-multiguild-shim-v1';
const original = path.join(process.resourcesPath, 'fluxer-multiguild', 'app.asar');
const pkg = JSON.parse(fs.readFileSync(path.join(original, 'package.json'), 'utf8'));

app.setAppPath(original);
app.name = pkg.productName || pkg.name;
if (pkg.version) app.setVersion(pkg.version);
if (pkg.desktopName && typeof app.setDesktopName === 'function') app.setDesktopName(pkg.desktopName);

if (process.env.FLUXER_MULTIGUILD !== '0') {
	// Same places as plugin/paths.cjs.
	const dataHome =
		process.platform === 'win32'
			? process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
			: process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
	const plugin = path.join(dataHome, 'fluxer-multiguild', 'main.cjs');
	try {
		if (fs.existsSync(plugin)) require(plugin).start({ app, marker: MARKER, originalPackage: pkg });
	} catch (error) {
		console.error('[fluxer-multiguild] plugin failed to load, continuing without it:', error);
	}
}

import(pathToFileURL(path.join(original, pkg.main)).href).catch((error) => {
	console.error('[fluxer-multiguild] original app failed to start:', error);
	app.exit(1);
});
