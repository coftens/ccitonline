// Parse a .dwg into JSON with libredwg (WASM). GPL library: build-time tool only, never bundled into the game.
// Usage: node dwg_parse.mjs input.dwg out.json
import { Dwg_File_Type, LibreDwg } from '@mlightcad/libredwg-web';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [, , input, output] = process.argv;
// The package doesn't export package.json, so locate wasm/ from the resolved entry (dist/…) instead.
const entry = fileURLToPath(import.meta.resolve('@mlightcad/libredwg-web'));
const wasmDir = path.join(path.dirname(entry), '..', 'wasm') + path.sep;

const libredwg = await LibreDwg.create(wasmDir);
const dwg = libredwg.dwg_read_data(new Uint8Array(fs.readFileSync(input)), Dwg_File_Type.DWG);
const db = libredwg.convert(dwg);
libredwg.dwg_free(dwg);
fs.writeFileSync(output, JSON.stringify(db, (k, v) => (typeof v === 'bigint' ? Number(v) : v)));
console.log('entities', db.entities.length, '->', output);
