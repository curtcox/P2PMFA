#!/usr/bin/env node
/**
 * Runs every Python reference in spec/reference/ against its vectors file, all at once.
 *
 *   npm run vectors         recompute and compare (CI)
 *   npm run vectors:write   regenerate the vectors files
 *
 * REFERENCES is the only list: scripts/vectors.test.js fails if a reference is missing from it.
 */
import { execFile } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** [Python reference in spec/reference/, vectors file in spec/] */
export const REFERENCES = [
  ['p2pmfa_ref.py', 'test-vectors.json'],
  ['evidence_ref.py', 'evidence-vectors.json'],
  ['circle_alert_ref.py', 'circle-alert-vectors.json'],
  ['presence_ref.py', 'presence-vectors.json'],
  ['vouch_ref.py', 'vouch-vectors.json'],
  ['link_check_ref.py', 'link-check-vectors.json'],
  ['link_ref.py', 'link-vectors.json'],
];

const run = (mode, [reference, vectors]) => new Promise((resolve) => {
  execFile('python3', [`spec/reference/${reference}`, mode, `spec/${vectors}`], (error, stdout, stderr) => {
    process.stdout.write(stdout);
    process.stderr.write(stderr);
    if (error) console.error(`✗ ${reference} ${mode} ${vectors} failed`);
    resolve(!error);
  });
});

async function main([mode]) {
  if (mode !== '--check' && mode !== '--write') {
    console.error('Use --check or --write.');
    return 2;
  }
  const passed = await Promise.all(REFERENCES.map((entry) => run(mode, entry)));
  return passed.every(Boolean) ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) process.exitCode = await main(process.argv.slice(2));
