import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { basename } from 'node:path';

// The offline release path can supply pre-existing files instead of archives.
// Require the same exact binaries that CI extracts before accepting their provenance.
const pins = new Map();
for (const engine of ['sing-box', 'xray']) {
  const manifest = JSON.parse(readFileSync(new URL(`./${engine}-core-assets.json`, import.meta.url), 'utf8'));
  for (const [target, asset] of Object.entries(manifest.targets)) {
    const name = target === 'aarch64-linux-android'
      ? (engine === 'sing-box' ? 'libbox.aar' : 'libxray.so')
      : `${engine}-${target}${target.endsWith('windows-msvc') ? '.exe' : ''}`;
    pins.set(name, { ...asset, version: manifest.version });
  }
}
const records = process.argv.slice(2).map((file) => {
  const name = basename(file);
  const size = statSync(file).size;
  const sha256 = createHash('sha256').update(readFileSync(file)).digest('hex');
  const pin = pins.get(name);
  if (pin && (size !== pin.executableSize || sha256 !== pin.executableSha256)) {
    throw new Error(`${name} does not match the pinned release ${pin.version}. Refresh the local core files.`);
  }
  return { name, size, sha256 };
});
process.stdout.write(JSON.stringify(records, null, 2) + '\n');
