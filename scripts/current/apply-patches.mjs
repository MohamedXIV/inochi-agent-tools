import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const manifest = JSON.parse(readFileSync(resolve(root, 'native/current-patches/manifest.json'), 'utf8'));

if (!Array.isArray(manifest.patches)) {
  throw new Error('native/current-patches/manifest.json: patches must be an array');
}
if (manifest.patches.length > 0) {
  throw new Error(`unsupported external patches declared: ${manifest.patches.map((p) => p.id).join(', ')}`);
}

console.log(`applied 0 external current-upstream patches (all compatibility fixes live in pinned fork ${manifest.upstreamCommit})`);
