'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const shimDir = path.join(__dirname, '..', 'shim');

function unpack(file) {
	const buffer = fs.readFileSync(file);
	const headerSize = buffer.readUInt32LE(4);
	const jsonSize = buffer.readUInt32LE(12);
	const index = JSON.parse(buffer.subarray(16, 16 + jsonSize).toString());
	const out = {};
	for (const [name, entry] of Object.entries(index.files)) {
		const start = 8 + headerSize + Number(entry.offset);
		out[name] = buffer.subarray(start, start + entry.size).toString();
	}
	return out;
}

test('the committed shim archive matches its sources (run: node tools/pack-shim.mjs)', () => {
	const files = unpack(path.join(shimDir, 'app.asar'));
	for (const name of ['package.json', 'index.js']) {
		assert.equal(files[name], fs.readFileSync(path.join(shimDir, name), 'utf8'), `${name} differs`);
	}
});

test('the shim carries the marker the installer looks for', () => {
	assert.ok(fs.readFileSync(path.join(shimDir, 'app.asar')).includes('fluxer-multiguild-shim-v1'));
});
