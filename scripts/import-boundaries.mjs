/**
 * Which app folders may import what. eslint.config.js turns this into rules, and
 * import-boundaries.test.js keeps the baseline exact, so it can only shrink.
 *
 * Screens show things: they may not import storage or providers. BASELINE_PATH lists the screens
 * that still do and exactly which modules; ^screen-boundaries removes them.
 */
import { readdirSync, readFileSync } from 'node:fs';

export const BASELINE_PATH = 'scripts/import-boundaries-baseline.json';
const SCREENS = 'app/js/screens';
const PRIVATE = /from '\.\.\/(store\.js|providers\/[^']+)'/g;

export const readBaseline = () => JSON.parse(readFileSync(BASELINE_PATH, 'utf8'));

/** What each screen imports today across the boundary. */
export function crossings() {
  const found = {};
  for (const name of readdirSync(SCREENS).filter((file) => file.endsWith('.js') && !file.endsWith('.test.js')).sort()) {
    const modules = [...readFileSync(`${SCREENS}/${name}`, 'utf8').matchAll(PRIVATE)].map((m) => m[1]).sort();
    if (modules.length) found[name] = modules;
  }
  return found;
}

const rule = (allowed) => ({
  'no-restricted-imports': ['error', { patterns: [{
    group: ['**/store.js', '**/providers/**', ...allowed.map((module) => `!../${module}`)],
    message: 'Screens may not import storage or providers. Put the logic in an app module and import that.',
  }] }],
});

/** ESLint blocks: the rule for every screen, then the exact exceptions still in the baseline. */
export const screenRules = (baseline = readBaseline()) => [
  { files: [`${SCREENS}/**/*.js`], rules: rule([]) },
  ...Object.entries(baseline).map(([name, modules]) => ({ files: [`${SCREENS}/${name}`], rules: rule(modules) })),
];
