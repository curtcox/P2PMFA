#!/usr/bin/env node
/**
 * Copies third-party browser code and its license text from node_modules into app/vendor/ and
 * records hashes. Files from a project that publishes no package are committed by hand and pinned
 * here by hash.
 *
 *   node scripts/vendor.mjs           copy and rewrite app/vendor/VENDOR.json
 *   node scripts/vendor.mjs --check   fail if a vendored file differs from VENDOR.json or node_modules
 *
 * Vendored files are committed so the app is a fixed set of files that can be published by hash.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

export const MANIFEST = 'app/vendor/VENDOR.json';
// Only the Fragment Kit modules this app uses, at the kit's own paths so their imports resolve.
// The package is the exact release named in package.json; package-lock.json records its hash.
const KIT = [
  'LICENSE',
  'src/connect/config.js', 'src/connect/dba.js', 'src/connect/errors.js', 'src/connect/strict.js',
  'src/core/bytes.js', 'src/core/callbacks.js', 'src/core/cid.js', 'src/core/storage.js',
  'src/qr/decoder.js', 'src/qr/encode.js', 'src/qr/scan.js',
  'src/ui/dialog.js',
  'vendor/LICENSE-jsQR', 'vendor/jsqr/jsQR-fk.js', 'vendor/jsqr/package.json',
];
export const FILES = KIT.map(file => ({ pkg: 'fragment-kit', from: `node_modules/fragment-kit/${file}`, to: `app/vendor/fragment-kit/${file}`,
  license: file.startsWith('vendor/') ? 'Apache-2.0' : 'MIT' }));

// SubEtha's problem report client, from https://subetha.us/sdk/v0.1.0/reports.js, and SubEtha's licence.
const PINNED = [
  ['reports.js', '7b60a867e95a2e853d42538bc038ac06d96ddc04df028d3f9d488d1ff27d423c'],
  ['LICENSE', '4b98ca359e198179443e1cd7c604f6cc579e7879122583352fbaa1bddb11ae53'],
].map(([file, hash]) => ({ to: `app/vendor/subetha-reports/${file}`,
  entry: { file: `subetha-reports/${file}`, package: 'subetha-reports', version: '0.1.0', license: 'MIT', sha256: hash } }));

const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
const version = (pkg) => JSON.parse(readFileSync(`node_modules/${pkg}/package.json`, 'utf8')).version;

function write() {
  const wrong = PINNED.filter((f) => !existsSync(f.to) || sha256(f.to) !== f.entry.sha256);
  for (const f of wrong) console.error(`✗ ${f.to} is not the pinned file`);
  if (wrong.length) return 1;
  const entries = FILES.map((f) => {
    mkdirSync(dirname(f.to), { recursive: true });
    copyFileSync(f.from, f.to);
    return { file: f.to.replace('app/vendor/', ''), package: f.pkg, version: version(f.pkg), license: f.license, sha256: sha256(f.to) };
  }).concat(PINNED.map((f) => f.entry));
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
    } else if (existsSync(f.from) && sha256(f.from) !== actual) {
      console.error(`✗ ${f.to} differs from ${f.from}; run npm run vendor`);
      failed++;
    } else if (existsSync(f.from) && entry.version !== version(f.pkg)) {
      console.error(`✗ ${MANIFEST} records ${f.pkg}@${entry.version} but ${version(f.pkg)} is installed`);
      failed++;
    }
  }
  for (const { to, entry } of PINNED) {
    const recorded = manifest.files.find((e) => e.file === entry.file);
    if (!existsSync(to) || sha256(to) !== entry.sha256 || JSON.stringify(recorded) !== JSON.stringify(entry)) {
      console.error(`✗ ${to} or its entry in ${MANIFEST} is not the pinned file`);
      failed++;
    }
  }
  if (!failed) console.log(`✓ ${FILES.length + PINNED.length} vendored files match their hashes.`);
  return failed ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  process.exitCode = process.argv[2] === '--check' ? check() : write();
}
