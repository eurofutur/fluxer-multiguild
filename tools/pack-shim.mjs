#!/usr/bin/env node
// Packs shim/ into shim/app.asar (asar format, no dependency). Deterministic.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'shim');
const names = ['package.json', 'index.js'];
const files = {};
const bodies = [];
let offset = 0;
for (const name of names) {
	const body = readFileSync(join(root, name));
	files[name] = { size: body.length, offset: String(offset) };
	offset += body.length;
	bodies.push(body);
}
const json = Buffer.from(JSON.stringify({ files }));
const aligned = Math.ceil(json.length / 4) * 4;
const header = Buffer.alloc(16 + aligned);
header.writeUInt32LE(4, 0);
header.writeUInt32LE(8 + aligned, 4);
header.writeUInt32LE(4 + aligned, 8);
header.writeUInt32LE(json.length, 12);
json.copy(header, 16);
const out = join(root, 'app.asar');
writeFileSync(out, Buffer.concat([header, ...bodies]));
console.log(`wrote ${out}`);
