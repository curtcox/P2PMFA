#!/usr/bin/env node
/**
 * Copies third-party browser code and its license text from node_modules into app/vendor/ and
 * records hashes.
 *
 *   node scripts/vendor.mjs           copy and rewrite app/vendor/VENDOR.json
 *   node scripts/vendor.mjs --check   fail if a vendored file differs from VENDOR.json or node_modules
 *
 * Vendored files are committed so the app is a fixed set of files that can be published by hash.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const MANIFEST = 'app/vendor/VENDOR.json';
export const FILES = [
  { pkg: 'qrcode-generator', from: 'node_modules/qrcode-generator/dist/qrcode.mjs', to: 'app/vendor/qrcode.mjs', license: 'MIT' },
  { pkg: 'jsqr', from: 'node_modules/jsqr/dist/jsQR.js', to: 'app/vendor/jsQR.js', license: 'Apache-2.0' },
  // License texts travel with the copies. qrcode-generator's npm package has none, so its file
  // was taken from `source`; only its recorded hash is checked.
  { pkg: 'qrcode-generator', source: 'https://github.com/kazuhikoarase/qrcode-generator/blob/83b7e8fe3fddd3b0368dbafd6ce56995bd25e3c8/LICENSE', to: 'app/vendor/qrcode.LICENSE.txt', license: 'MIT' },
  { pkg: 'jsqr', from: 'node_modules/jsqr/LICENSE', to: 'app/vendor/jsQR.LICENSE.txt', license: 'Apache-2.0' },
];

const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
const version = (pkg) => JSON.parse(readFileSync(`node_modules/${pkg}/package.json`, 'utf8')).version;

function write() {
  const entries = FILES.map((f) => {
    if (f.from) copyFileSync(f.from, f.to);
    return { file: f.to.replace('app/vendor/', ''), package: f.pkg, version: version(f.pkg), license: f.license, ...(f.source ? { source: f.source } : {}), sha256: sha256(f.to) };
  });
  writeFileSync(MANIFEST, `${JSON.stringify({ comment: 'Written by scripts/vendor.mjs. Do not edit vendored files.', files: entries }, null, 2)}\n`);
  console.log(`Vendored ${entries.length} files.`);
  return 0;
}

function check() {
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  let failed = 0;
  for (const f of FILES) {
    const entry = manifest.files.find((e) => `app/vendor/${e.file}` === f.to);
    const actual = existsSync(f.to) ? sha256(f.to) : 'missing';
    if (!entry || entry.sha256 !== actual) {
      console.error(`✗ ${f.to} does not match ${MANIFEST}`);
      failed++;
    } else if (f.from && existsSync(f.from) && sha256(f.from) !== actual) {
      console.error(`✗ ${f.to} differs from ${f.from}; run npm run vendor`);
      failed++;
    } else if (f.from && existsSync(f.from) && entry.version !== version(f.pkg)) {
      console.error(`✗ ${MANIFEST} records ${f.pkg}@${entry.version} but ${version(f.pkg)} is installed`);
      failed++;
    }
  }
  if (!failed) console.log(`✓ ${FILES.length} vendored files match their hashes.`);
  return failed ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  process.exitCode = process.argv[2] === '--check' ? check() : write();
}
