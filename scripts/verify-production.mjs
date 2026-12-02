#!/usr/bin/env node
/**
 * Post-deploy checks for the three origins. Exits non-zero on any failure.
 *   node scripts/verify-production.mjs
 * Override hosts for staging with APP_ORIGIN, SITE_ORIGIN (no trailing slash).
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const APP = process.env.APP_ORIGIN || 'https://app.p2pmfa.org';
const SITE = process.env.SITE_ORIGIN || 'https://p2pmfa.org';
const REDIRECTS = ['https://p2pmfa.com', 'https://www.p2pmfa.com', 'https://p2pmfa.net', 'https://www.p2pmfa.net', 'https://www.p2pmfa.org'];

const summary = (feature) => JSON.parse(readFileSync(`disclosures/${feature}.json`, 'utf8')).summary;

export async function checks() {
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
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000), ...opts });
    return { res, text: res.status === 200 ? await res.text() : '' };
  };
  const expect = (cond, msg) => {
    if (!cond) throw new Error(msg);
  };

  await check(`${APP}/ serves the app with its CSP`, async () => {
    const { res, text } = await get(`${APP}/`);
    expect(res.status === 200, `status ${res.status}`);
    expect(/script-src 'self'/.test(res.headers.get('content-security-policy') || ''), 'missing CSP');
    expect(text.includes(summary('id-app')), 'disclosure summary missing from index.html');
  });
  for (const path of ['/sw.js', '/js/core/protocol.js', '/vendor/jsQR.js', '/manifest.webmanifest', '/js/device-unlock.js', '/js/safety-guides.js', '/js/screens/limits.js', '/js/screens/response.js']) {
    await check(`${APP}${path} is published`, async () => expect((await get(`${APP}${path}`)).res.status === 200, 'not 200'));
  }
  await check(`${APP}/sw.js matches this checkout`, async () => {
    const { text } = await get(`${APP}/sw.js`);
    expect(text === readFileSync('app/sw.js', 'utf8'), 'different build: deploy this checkout before running owner checks');
  });
  await check(`${APP} does not publish tests`, async () => expect((await get(`${APP}/js/core/protocol.test.js`)).res.status === 404, 'test file is public'));
  await check(`${SITE}/ serves the site`, async () => {
    const { res, text } = await get(`${SITE}/`);
    expect(res.status === 200, `status ${res.status}`);
    expect(/connect-src 'none'/.test(res.headers.get('content-security-policy') || ''), 'missing CSP');
    expect(text.replace(/\s+/g, ' ').includes(summary('site')), 'disclosure summary missing');
  });
  for (const path of ['/procedures/money-rule.html', '/procedures/limits-checkup.html', '/procedures/after-a-scam.html']) {
    await check(`${SITE}${path} is published`, async () => {
      let { res } = await get(`${SITE}${path}`);
      if ([301, 302, 307, 308].includes(res.status)) {
        const canonical = `${SITE}${path.replace(/\.html$/, '')}`;
        expect(new URL(res.headers.get('location') || '', `${SITE}${path}`).href === canonical, 'unexpected HTML redirect');
        ({ res } = await get(canonical));
      }
      expect(res.status === 200, `status ${res.status}`);
    });
  }
  for (const origin of REDIRECTS) {
    await check(`${origin}/x redirects to the site`, async () => {
      const { res } = await get(`${origin}/x`);
      expect([301, 308].includes(res.status), `status ${res.status}`);
      expect(res.headers.get('location') === `${SITE}/x`, `location ${res.headers.get('location')}`);
    });
  }
  return results;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const results = await checks();
  for (const [ok, name] of results) console.log(`${ok ? '✓' : '✗'} ${name}`);
  process.exitCode = results.every(([ok]) => ok) ? 0 : 1;
}
