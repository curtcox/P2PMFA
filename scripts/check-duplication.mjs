#!/usr/bin/env node
/**
 * Copy-paste detection (jscpd) with a ratchet, for app/, guarded-line/, scripts/ and tests/.
 *
 *   npm run check:duplication                      fail on any copy the baseline does not allow
 *   npm run check:duplication -- --update-baseline lower or drop entries after removing copies
 *
 * The baseline counts copies for each pair of files, not in total, so tidying one place cannot
 * make room for a new copy somewhere else. See docs/architecture-checks.md.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const BASELINE_PATH = 'scripts/duplication-baseline.json';
const ROOTS = ['app', 'guarded-line', 'scripts', 'tests'];
/** Vendored, installed and generated files; their sources are checked instead. */
const IGNORED = ['**/node_modules/**', 'app/vendor/**', 'guarded-line/assets/**', 'app/js/disclosures*.js'];
const MIN_TOKENS = 50, MIN_LINES = 3;

/** Copies per pair of files, as { "a.js | b.js": count }, from a jscpd JSON report. */
export function countPairs(report) {
  const counts = {};
  for (const { firstFile, secondFile } of report.duplicates) {
    const pair = [firstFile.name, secondFile.name].sort().join(' | ');
    counts[pair] = (counts[pair] || 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** @returns {{added: string[], stale: string[]}} pairs over their allowance, and allowances now too high */
export function compare(counts, baseline) {
  return {
    added: Object.keys(counts).filter((pair) => counts[pair] > (baseline[pair] || 0)),
    stale: Object.keys(baseline).filter((pair) => (counts[pair] || 0) < baseline[pair]),
  };
}

/** The baseline after removals: entries are lowered or dropped, never added or raised. */
export const tighten = (counts, baseline) => Object.fromEntries(Object.entries(baseline)
  .map(([pair, allowed]) => [pair, Math.min(allowed, counts[pair] || 0)]).filter(([, allowed]) => allowed));

export function scan(roots = ROOTS) {
  const output = mkdtempSync(join(tmpdir(), 'p2pmfa-jscpd-'));
  try {
    execFileSync(process.execPath, ['node_modules/jscpd/run-jscpd.js', ...roots, '--format', 'javascript', '--min-tokens', String(MIN_TOKENS),
      '--min-lines', String(MIN_LINES), '--ignore', IGNORED.join(','), '--reporters', 'json', '--output', output, '--silent'], { stdio: ['ignore', 'ignore', 'inherit'] });
    const report = JSON.parse(readFileSync(join(output, 'jscpd-report.json'), 'utf8'));
    if (!report.statistics.total.sources) throw new Error('jscpd read no files');
    return report;
  } finally { rmSync(output, { recursive: true, force: true }); }
}

function main(args) {
  const report = scan(), counts = countPairs(report);
  const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'));
  if (args.includes('--update-baseline')) {
    writeFileSync(BASELINE_PATH, `${JSON.stringify(tighten(counts, baseline), null, 2)}\n`);
    console.log(`${BASELINE_PATH} updated.`);
    return 0;
  }
  const { added, stale } = compare(counts, baseline);
  for (const pair of added) {
    console.error(`✗ ${pair}: ${counts[pair]} copies, ${baseline[pair] || 0} allowed. Share the code instead.`);
    for (const { firstFile: a, secondFile: b } of report.duplicates) {
      if ([a.name, b.name].sort().join(' | ') === pair) console.error(`    ${a.name}:${a.start}-${a.end} and ${b.name}:${b.start}-${b.end}`);
    }
  }
  for (const pair of stale) console.error(`✗ ${pair}: fewer copies than the baseline allows. Run npm run check:duplication -- --update-baseline`);
  if (added.length || stale.length) return 1;
  console.log(`✓ ${report.statistics.total.sources} files, no copies beyond the ${Object.values(baseline).reduce((a, b) => a + b, 0)} in the baseline.`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) process.exitCode = main(process.argv.slice(2));
