#!/usr/bin/env node
/**
 * Post-deploy checks for the three origins. Exits non-zero on any failure.
 *   node scripts/verify-production.mjs           check once
 *   node scripts/verify-production.mjs --wait    just deployed: retry while the new files spread
 * Override hosts for staging with APP_ORIGIN, SITE_ORIGIN (no trailing slash).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { SERVICES } from '../app/js/services.js';
import { cachedFiles } from './build-sw-version.mjs';

const DEFAULT_APP = SERVICES.app;
const DEFAULT_SITE = SERVICES.site;
const DEFAULT_REDIRECTS = [
  'https://p2pmfa.com',
  'https://www.p2pmfa.com',
  'https://p2pmfa.net',
  'https://www.p2pmfa.net',
  'https://www.p2pmfa.org',
];
const EXCLUDED_TESTS = ['/sw.test.js', '/js/core/protocol.test.js', '/js/call-log-monitor.test.js', '/js/guarded-line-config.test.js'];

const summary = (feature) => JSON.parse(readFileSync(`disclosures/${feature}.json`, 'utf8')).summary;

/** Every asset path listed in app/sw.js FILES (excluding './'). */
export function cachedAppFiles() {
  return cachedFiles(readFileSync('app/sw.js', 'utf8')).map((f) => `/${f}`);
}

/** Every HTML guide/printable page in site/procedures/ and site/print/. */
export function siteHtmlPages() {
  const pages = [];
  for (const dir of ['procedures', 'print']) {
    for (const file of readdirSync(join('site', dir)).sort()) {
      if (file.endsWith('.html')) pages.push(`/${dir}/${file}`);
    }
  }
  return pages;
}

async function runBatched(items, concurrency, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += concurrency) {
    out.push(...await Promise.all(items.slice(i, i + concurrency).map(fn)));
  }
  return out;
}

export async function checks({
  appOrigin = process.env.APP_ORIGIN || DEFAULT_APP,
  siteOrigin = process.env.SITE_ORIGIN || DEFAULT_SITE,
  redirects = process.env.SKIP_REDIRECTS === '1' ? [] : DEFAULT_REDIRECTS,
  fetchImpl = fetch,
} = {}) {
  const APP = appOrigin.replace(/\/+$/, '');
  const SITE = siteOrigin.replace(/\/+$/, '');
  const results = [];
  const check = async (name, fn) => {
    try {
      await fn();
      results.push([true, name]);
    } catch (e) {
      results.push([false, `${name}: ${e.message}`]);
    }
  };
  const get = async (url, opts) => {
    const res = await fetchImpl(url, { redirect: 'manual', signal: AbortSignal.timeout(15000), ...opts });
    return { res, text: res.status === 200 ? await res.text() : '' };
  };
  const expect = (cond, msg) => {
    if (!cond) throw new Error(msg);
  };
  const getHtmlPage = async (origin, path) => {
    let { res, text } = await get(`${origin}${path}`);
    if ([301, 302, 307, 308].includes(res.status)) {
      const canonical = `${origin}${path === '/index.html' ? '/' : path.replace(/\.html$/, '')}`;
      expect(new URL(res.headers.get('location') || '', `${origin}${path}`).href === canonical, `unexpected redirect for ${path}`);
      ({ res, text } = await get(canonical));
    }
    return { res, text };
  };

  await check(`${APP}/ serves the app with security headers and exact index.html`, async () => {
    const { res, text } = await get(`${APP}/`);
    expect(res.status === 200, `status ${res.status}`);
    const csp = res.headers.get('content-security-policy') || '';
    expect(/script-src 'self'/.test(csp), 'missing script-src CSP');
    expect(csp.includes(`frame-src ${SERVICES.dba}`), 'missing DBA frame-src CSP');
    expect(/frame-ancestors 'none'/.test(csp), 'missing frame-ancestors CSP');
    expect(/object-src 'none'/.test(csp), 'missing object-src CSP');
    expect(res.headers.get('x-content-type-options') === 'nosniff', 'missing nosniff');
    expect(res.headers.get('referrer-policy') === 'no-referrer', 'missing Referrer-Policy');
    expect(res.headers.get('cross-origin-opener-policy') === 'same-origin', 'missing COOP');
    expect(res.headers.get('cross-origin-resource-policy') === 'same-origin', 'missing CORP');
    expect(res.headers.get('x-frame-options') === 'DENY', 'missing X-Frame-Options');
    expect(/max-age=\d+/.test(res.headers.get('strict-transport-security') || ''), 'missing HSTS');
    expect(text.includes(summary('id-app')), 'disclosure summary missing from index.html');
    expect(text === readFileSync('app/index.html', 'utf8'), 'index.html differs from this checkout');
  });

  await check(`${APP}/sw.js matches this checkout with no-cache`, async () => {
    const { res, text } = await get(`${APP}/sw.js`);
    expect(res.status === 200, `status ${res.status}`);
    expect((res.headers.get('cache-control') || '').includes('no-cache'), 'missing no-cache on /sw.js');
    expect(text === readFileSync('app/sw.js', 'utf8'), 'different build: deploy this checkout before running owner checks');
  });

  await check(`${APP}/.well-known/256t-app.json serves the capability manifest with CORS`, async () => {
    const { res, text } = await get(`${APP}/.well-known/256t-app.json`);
    expect(res.status === 200, `status ${res.status}`);
    expect((res.headers.get('content-type') || '').includes('application/json'), 'missing application/json content-type');
    expect(res.headers.get('access-control-allow-origin') === '*', 'missing CORS allow-origin');
    expect(res.headers.get('cross-origin-resource-policy') === 'cross-origin', 'missing cross-origin CORP');
    expect(text === readFileSync('app/.well-known/256t-app.json', 'utf8'), '256t-app.json differs from this checkout');
  });

  const appFiles = cachedAppFiles();
  await check(`${APP} publishes all ${appFiles.length} service-worker cached assets`, async () => {
    const missing = [];
    await runBatched(appFiles, 8, async (path) => {
      const { res } = path === '/index.html' ? await getHtmlPage(APP, path) : await get(`${APP}${path}`);
      if (res.status !== 200) missing.push(`${path} (${res.status})`);
    });
    expect(missing.length === 0, `missing assets: ${missing.slice(0, 5).join(', ')}`);
  });

  await check(`${APP} excludes test files`, async () => {
    const exposed = [];
    for (const path of EXCLUDED_TESTS) {
      const { res } = await get(`${APP}${path}`);
      if (res.status !== 404) exposed.push(`${path} (${res.status})`);
    }
    expect(exposed.length === 0, `test files public: ${exposed.join(', ')}`);
  });

  await check(`${SITE}/ serves the site with security headers`, async () => {
    const { res, text } = await get(`${SITE}/`);
    expect(res.status === 200, `status ${res.status}`);
    const csp = res.headers.get('content-security-policy') || '';
    expect(/connect-src 'none'/.test(csp), 'missing connect-src none CSP');
    expect(/frame-ancestors 'none'/.test(csp), 'missing frame-ancestors CSP');
    expect(res.headers.get('x-content-type-options') === 'nosniff', 'missing nosniff');
    expect(res.headers.get('x-frame-options') === 'DENY', 'missing X-Frame-Options');
    expect(res.headers.get('cross-origin-resource-policy') === 'same-origin', 'missing CORP');
    expect(/max-age=\d+/.test(res.headers.get('strict-transport-security') || ''), 'missing HSTS');
    expect(text.replace(/\s+/g, ' ').includes(summary('site')), 'disclosure summary missing');
  });

  const sitePages = siteHtmlPages();
  await check(`${SITE} publishes all ${sitePages.length} procedure and print pages`, async () => {
    const missing = [];
    await runBatched(sitePages, 6, async (path) => {
      const { res, text } = await getHtmlPage(SITE, path);
      if (res.status !== 200) missing.push(`${path} (${res.status})`);
      if (path === '/procedures/safe-word.html' && !text.includes('id="not-safe"')) {
        missing.push(`${path} (missing D6 duress phrase section)`);
      }
    });
    expect(missing.length === 0, `broken pages: ${missing.slice(0, 5).join(', ')}`);
  });

  await check(`${SITE} returns 404 for unknown paths`, async () => {
    const { res } = await get(`${SITE}/no-such-p2pmfa-page`);
    expect(res.status === 404, `status ${res.status}`);
  });

  for (const origin of redirects) {
    await check(`${origin}/x redirects to the site`, async () => {
      const { res } = await get(`${origin}/x`);
      expect([301, 308].includes(res.status), `status ${res.status}`);
      expect(res.headers.get('location') === `${SITE}/x`, `location ${res.headers.get('location')}`);
      expect(/max-age=\d+/.test(res.headers.get('strict-transport-security') || ''), 'missing HSTS on redirect');
      expect(res.headers.get('referrer-policy') === 'no-referrer', 'missing Referrer-Policy on redirect');
    });
  }
  return results;
}

/** Repeats the whole set until one round passes completely, or returns the last round's failures. */
export async function settle(round, { attempts = 10, pause = () => delay(10_000) } = {}) {
  for (let left = attempts; ; left--) {
    const results = await round();
    const failed = results.filter(([ok]) => !ok);
    if (!failed.length || left <= 1) return results;
    console.log(`Not ready yet; checking again. ${failed.map(([, name]) => name).join('; ')}`);
    await pause();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const results = await settle(checks, process.argv.includes('--wait') ? {} : { attempts: 1 });
  for (const [ok, name] of results) console.log(`${ok ? '✓' : '✗'} ${name}`);
  process.exitCode = results.every(([ok]) => ok) ? 0 : 1;
}
