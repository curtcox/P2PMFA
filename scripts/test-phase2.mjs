/** Explicit opt-in local integration command, separate from offline app tests. */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { startPhase2Stack } from './phase2-local.mjs';
import { verifyPhase2 } from './phase2-scenario.mjs';
import { verifyProtectedService } from './phase2-protected-service.mjs';
import { prepareAccountCircle } from './phase2-account-circle.mjs';
import { verifyServiceBinding } from './phase2-service-binding.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const input = process.argv.slice(2), circleOnly = input.includes('--account-circle-browser'), evidenceOnly = input.includes('--evidence-publish-browser');
const modes = ['--browser', '--account-circle-browser', '--evidence-publish-browser'], browser = modes.some(flag => input.includes(flag));
const args = input.filter(arg => !modes.includes(arg));
if (modes.filter(flag => input.includes(flag)).length > 1) throw new Error('Choose one browser check mode');
if (args.includes('--help')) {
  console.log('Usage: npm run test:phase2 -- [--browser | --account-circle-browser | --evidence-publish-browser] [--port-base N]\nSibling checkouts: DBA_DIR, HASHBIN_DIR, CRONLY_DIR, SUBETHA_DIR, TALLY_DIR (default: sibling directories).\n--browser adds real Chromium app stores; --account-circle-browser checks account setup; --evidence-publish-browser also checks encrypted-file publishing on that bound account. Install Chromium first.\nInstall sibling dependencies first; see docs/phase2-integration.md. No production services or accounts.');
} else {
  const base = args.length ? Number(args[1]) : 18870;
  if (args.length && (args.length !== 2 || args[0] !== '--port-base') || !Number.isInteger(base) || base < 1024 || base > 65526) throw new Error('Use --help; port base must be 1024–65526');
  const repos = Object.fromEntries(Object.entries({ dba: 'device-based-auth', hashbin: 'hashbin.org', cronly: 'cronly', subetha: 'subetha', tally: 'tally' }).map(([name, directory]) => [name, resolve(process.env[`${name.toUpperCase()}_DIR`] || resolve(root, '..', directory))]));
  const pins = JSON.parse(await readFile(new URL('./phase2-revisions.json', import.meta.url), 'utf8'));
  for (const [name, repo] of Object.entries(repos)) {
    const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
    if (revision !== pins[name].commit) throw new Error(`${name} must use pinned revision ${pins[name].commit}; select its checkout with ${name.toUpperCase()}_DIR.`);
    if (execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: repo, encoding: 'utf8' }).trim()) throw new Error(`${name} has tracked changes; use a clean checkout for acceptance evidence.`);
    console.log(`${name}: ${revision}`);
  }
  const stack = await startPhase2Stack({ repos, base, browserOrigins: browser });
  try {
    const accountBrowser = async () => {
      const { verifyAccountCircleBrowser } = await import('./phase2-browser-circle.mjs');
      await verifyAccountCircleBrowser(stack.sites, stack.ownCleanup, { evidence: !circleOnly });
    };
    if (circleOnly || evidenceOnly) { await accountBrowser(); } else {
      // Issue older ungated account credentials before policy activation; setup sends no uploads.
      const checkAccountCircle = await prepareAccountCircle(stack.sites, repos.dba);
      // Configure audience policy before either service's first cached writing authorization lookup.
      await verifyProtectedService(stack.sites, repos.dba);
      await verifyServiceBinding(stack.sites, repos.dba);
      await checkAccountCircle();
      if (browser) await accountBrowser();
      const browserCheck = browser ? async options => {
        const { verifySignedBrowsers } = await import('./phase2-browser.mjs');
        await verifySignedBrowsers(stack.sites, { ...options, ownCleanup: stack.ownCleanup });
      } : null;
      await verifyPhase2(stack.sites, repos.dba, { browserCheck });
    }
  }
  finally { await stack.close(); }
}
