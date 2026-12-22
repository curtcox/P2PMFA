#!/usr/bin/env node
/**
 * Pre-deploy verification gate: runs all static checks, protocol vectors, unit tests,
 * reproducible release build/verify, and Wrangler dry-run packaging for all three Workers.
 * Does not touch production or require Cloudflare credentials.
 *   npm run preflight
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function run(cmd, args, extraEnv = {}) {
  console.log(`\n==> ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...extraEnv } });
}

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

for (const script of [
  'lint',
  'check:file-sizes',
  'check:disclosures',
  'check:services',
  'check:vendor',
  'check:guides',
  'check:guarded-line',
  'check:sw',
  'check:duplication',
  'check:drift',
  'vectors',
  'test',
  'release:build',
]) {
  run(npm, ['run', script]);
}
run(npm, ['run', 'release:verify', '--', 'dist/release/p2pmfa-release.tar']);

const wranglerHome = mkdtempSync(join(tmpdir(), 'p2pmfa-wrangler-'));
try {
  const env = { HOME: wranglerHome, XDG_CONFIG_HOME: wranglerHome, WRANGLER_SEND_METRICS: 'false' };
  for (const cfg of ['wrangler.app.toml', 'wrangler.site.toml', 'wrangler.redirect.toml']) {
    run(npx, ['wrangler', 'deploy', '--dry-run', '-c', cfg], env);
  }
} finally {
  rmSync(wranglerHome, { recursive: true, force: true });
}

const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const swVersion = /const VERSION = '([^']+)';/.exec(readFileSync('app/sw.js', 'utf8'))?.[1] || 'unknown';
const dirty = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim();

console.log('\n✓ Preflight passed.');
console.log(`  HEAD:       ${head}`);
console.log(`  sw.js:      ${swVersion}`);
if (dirty) {
  console.log('  WARNING:    Working tree has uncommitted changes. Commit before deploying so release:build matches.');
} else {
  console.log('  Working tree: clean. Ready for `npm run test:e2e`, `npm run deploy`, and `npm run verify:production`.');
}
