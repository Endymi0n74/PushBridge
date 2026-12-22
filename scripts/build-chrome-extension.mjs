// Construit l’extension Chrome / Edge (Manifest V3) à partir des sources
// communes de extension/ et du manifeste extension/manifest.chrome.json.
// Produit dist/pushbridge-chrome/ (dossier à charger dans le navigateur) et
// dist/pushbridge-chrome-<version>.zip (archive à joindre aux releases).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = path.join(root, 'extension');
const distDir = path.join(root, 'dist');

const SHARED_FILES = [
  'env.js',
  'app-colors.js',
  'alert-overlay.js',
  'background.js',
  'popup.html',
  'popup.css',
  'popup.js',
];
const ICON_FILES = ['icon-16.png', 'icon-32.png', 'icon-48.png', 'icon-128.png'];

const manifestPath = path.join(sourceDir, 'manifest.chrome.json');
const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
if (manifest.manifest_version !== 3) {
  throw new Error('Le manifeste Chrome doit être en Manifest V3.');
}

const version = manifest.version;
const outDir = path.join(distDir, 'pushbridge-chrome');
const zipPath = path.join(distDir, `pushbridge-chrome-${version}.zip`);

await fs.rm(outDir, { recursive: true, force: true });
await fs.mkdir(path.join(outDir, 'icons'), { recursive: true });

const zip = new JSZip();

async function addFile(srcPath, zipPathName) {
  const data = await fs.readFile(srcPath);
  const target = path.join(outDir, ...zipPathName.split('/'));
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, data);
  zip.file(zipPathName, data);
}

const manifestData = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
await fs.writeFile(path.join(outDir, 'manifest.json'), manifestData);
zip.file('manifest.json', manifestData);

for (const file of SHARED_FILES) {
  await addFile(path.join(sourceDir, file), file);
}
for (const icon of ICON_FILES) {
  await addFile(path.join(sourceDir, 'icons', icon), `icons/${icon}`);
}

const buffer = await zip.generateAsync({
  type: 'nodebuffer',
  compression: 'DEFLATE',
  compressionOptions: { level: 9 },
});
await fs.writeFile(zipPath, buffer);

const rel = (target) => path.relative(root, target).replace(/\\/g, '/');
console.log(`Extension Chrome / Edge ${version} : ${rel(outDir)}/`);
console.log(`Archive : ${rel(zipPath)} (${buffer.length} octets)`);
