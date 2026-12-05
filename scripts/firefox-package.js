import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { zipSync } from 'fflate';

// Firefox on Windows can hold a temporarily installed XPI open. Give each
// distinct build its own name so rebuilding never disturbs the loaded copy.
export async function firefoxPackage(dist) {
  const files = {};
  for (const name of ['manifest.json', 'background.js', 'content.js', 'picker.css']) {
    files[name] = await readFile(path.join(dist, 'firefox', name));
  }
  const bytes = Buffer.from(zipSync(files, { level: 6, mtime: new Date(2000, 0, 1) }));
  const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  return { file: path.join(dist, 'model-prices-firefox-' + digest + '.xpi'), bytes };
}
