#!/usr/bin/env node
/**
 * Checks lists that are kept by hand against their source:
 *   - every generator command has a check command that runs the same script;
 *   - every check runs in CI and in preflight, and is described in AGENTS.md;
 *   - generators and validators do not name features or app routes themselves.
 * Lists tied to one module are compared beside it: sw.js FILES (app/sw.test.js), docs/links.md and
 * panel routes (app/js/routes.test.js), vectors (scripts/vectors.test.js).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const scriptOf = (command = '') => /\bscripts\/[\w-]+\.mjs/.exec(command)?.[0];

/** `x:write` is checked by `check:x`, or by `x` itself. */
export function unpaired(scripts) {
  return Object.keys(scripts).filter((name) => name.endsWith(':write')).filter((name) => {
    const base = name.slice(0, -':write'.length);
    return ![`check:${base}`, base].some((check) => scripts[check]?.includes(scriptOf(scripts[name]) ?? '\0'));
  });
}

/** Checks that must run everywhere: every check:* command, and the unprefixed ones. */
export const requiredChecks = (scripts) => ['lint', 'vectors', 'test', ...Object.keys(scripts).filter((name) => name.startsWith('check:'))];

export function missingFrom({ scripts, ci, preflight, guide }) {
  const has = (text, name, before, after) => text.includes(`${before}${name}${after}`);
  return requiredChecks(scripts).flatMap((name) => [
    has(ci, name, name === 'test' ? 'run: npm ' : 'run: npm run ', '\n') ? null : `${name} does not run in .github/workflows/ci.yml`,
    has(preflight, name, "'", "'") ? null : `${name} does not run in scripts/preflight.mjs`,
    has(guide, name, name === 'test' ? '`npm ' : '`npm run ', '`') ? null : `${name} is not in the AGENTS.md command table`,
  ]).filter(Boolean);
}

/** Feature IDs with a hyphen (single words are also ordinary words) and app routes, as string literals. */
export function namedByHand(text, features) {
  const literals = [...text.matchAll(/(?<!summary\()(['"])([^'"\n]+)\1/g)].map((m) => m[2]);
  return literals.filter((value) => features.includes(value) && value.includes('-') || /^#\/\w/.test(value));
}

function main() {
  const read = (path) => readFileSync(path, 'utf8');
  const { scripts } = JSON.parse(read('package.json'));
  const features = readdirSync('disclosures').filter((name) => name.endsWith('.json')).map((name) => JSON.parse(read(`disclosures/${name}`)).feature)
    .filter((feature) => !existsSync(feature)); // `guarded-line` is also a folder, which scripts must name.
  const validators = readdirSync('scripts').filter((name) => /^(build|check|verify)-.*\.mjs$/.test(name));
  const problems = [
    ...unpaired(scripts).map((name) => `${name} has no check command that runs the same script`),
    ...missingFrom({ scripts, ci: read('.github/workflows/ci.yml'), preflight: read('scripts/preflight.mjs'), guide: read('AGENTS.md') }),
    ...validators.flatMap((name) => namedByHand(read(`scripts/${name}`), features).map((value) => `scripts/${name} names ${value} itself; read it from disclosures/ or app/js/routes.js`)),
  ];
  for (const problem of problems) console.error(`✗ ${problem}`);
  if (!problems.length) console.log(`✓ ${requiredChecks(scripts).length} checks and ${validators.length} generators and validators agree.`);
  return problems.length ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) process.exitCode = main();
