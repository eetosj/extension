import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { firefoxPackage } from './firefox-package.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = path.join(root, 'dist');
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const compiled = await build({
  absWorkingDir: root, entryPoints: ['src/content.js', 'src/background.js'],
  outdir: out, bundle: true, write: false, format: 'iife', charset: 'utf8',
  target: ['chrome124', 'firefox128'],
});
const assets = Object.fromEntries(compiled.outputFiles.map(file => [path.basename(file.path), file.contents]));
assets['picker.css'] = await readFile(path.join(root, 'src/picker.css'));
const common = {
  manifest_version: 3, name: 'ChatGPT Model Prices', version: pkg.version,
  description: pkg.description, permissions: ['storage'],
  host_permissions: ['https://developers.openai.com/*'],
  content_scripts: [{
    matches: ['https://chatgpt.com/*'], js: ['content.js'], css: ['picker.css'], run_at: 'document_idle',
  }],
};
const manifests = {
  chrome: { ...common, minimum_chrome_version: '124', background: { service_worker: 'background.js' } },
  firefox: { ...common, background: { scripts: ['background.js'] },
    browser_specific_settings: { gecko: {
      id: '{bc43077c-291e-48ac-9dc8-e9f4038ab0c9}', strict_min_version: '128.0',
      data_collection_permissions: { required: ['none'] },
    } },
  },
};

for (const [browser, manifest] of Object.entries(manifests)) {
  const files = { ...assets, 'manifest.json': Buffer.from(JSON.stringify(manifest, null, 2) + '\n') };
  const folder = path.join(out, browser);
  await mkdir(folder, { recursive: true });
  await Promise.all(Object.entries(files).map(([name, bytes]) => writeFile(path.join(folder, name), bytes)));
}
const archive = await firefoxPackage(out);
const staged = archive.file + '.' + process.pid + '.tmp';
try {
  const existing = await readFile(archive.file).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (!existing?.equals(archive.bytes)) {
    await writeFile(staged, archive.bytes);
    await rename(staged, archive.file);
  }
} finally {
  await rm(staged, { force: true });
}
console.log('Chrome: dist/chrome\nFirefox: ' + path.relative(root, archive.file));
