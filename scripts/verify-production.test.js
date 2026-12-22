import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import redirectWorker from '../workers/redirect/index.js';
import { createStaticHandler } from './serve.mjs';
import { cachedAppFiles, checks, settle, siteHtmlPages } from './verify-production.mjs';

function makeLocalFetch({ appHandler = createStaticHandler('app'), siteHandler = createStaticHandler('site') } = {}) {
  return async (url) => {
    const parsed = new URL(url);
    if (parsed.origin === 'https://app.p2pmfa.org') {
      const r = appHandler(`${parsed.pathname}${parsed.search}`);
      return new Response(r.body, { status: r.status, headers: r.headers });
    }
    if (parsed.origin === 'https://p2pmfa.org') {
      const r = siteHandler(`${parsed.pathname}${parsed.search}`);
      return new Response(r.body, { status: r.status, headers: r.headers });
    }
    return redirectWorker.fetch(new Request(url));
  };
}

describe('production verifier and static site integrity', () => {
  it('passes every check against the real local app, site and redirect handlers', async () => {
    expect(cachedAppFiles().length).toBeGreaterThan(80);
    expect(siteHtmlPages().length).toBeGreaterThanOrEqual(16);
    const results = await checks({ fetchImpl: makeLocalFetch() });
    const failures = results.filter(([ok]) => !ok);
    expect(failures).toEqual([]);
  });

  it('fails closed when sw.js drifts, a cached asset is missing, or a test file is exposed', async () => {
    const realApp = createStaticHandler('app');
    const brokenApp = (url) => {
      if (url === '/sw.js') return { status: 200, headers: { 'Cache-Control': 'no-cache' }, body: '// stale' };
      if (url === '/js/call-log-monitor.js') return { status: 404, headers: {}, body: 'gone' };
      if (url === '/sw.test.js') return { status: 200, headers: {}, body: 'leaked' };
      return realApp(url);
    };
    const results = await checks({ fetchImpl: makeLocalFetch({ appHandler: brokenApp }) });
    const failedNames = results.filter(([ok]) => !ok).map(([, name]) => name).join('\n');
    expect(failedNames).toContain('sw.js matches');
    expect(failedNames).toContain('missing assets: /js/call-log-monitor.js');
    expect(failedNames).toContain('test files public: /sw.test.js');
  });

  it('waits for a fresh deploy, but never passes a round with a failure', async () => {
    const bad = [[true, 'a'], [false, 'b']], good = [[true, 'a'], [true, 'b']];
    let rounds = 0, pauses = 0;
    const pause = async () => { pauses++; };
    expect(await settle(async () => (++rounds < 3 ? bad : good), { attempts: 5, pause })).toBe(good);
    expect([rounds, pauses]).toEqual([3, 2]);
    rounds = 0;
    expect(await settle(async () => { rounds++; return bad; }, { attempts: 3, pause })).toBe(bad);
    expect(rounds).toBe(3);
  });

  it('accepts Cloudflare canonical HTML redirects for the cached index and site pages', async () => {
    const realApp = createStaticHandler('app');
    const realSite = createStaticHandler('site');
    const appHandler = (url) => url === '/index.html'
      ? { status: 307, headers: { location: '/' }, body: '' } : realApp(url);
    const siteHandler = (url) => url.endsWith('.html')
      ? { status: 308, headers: { location: url.slice(0, -5) }, body: '' } : realSite(url);
    expect((await checks({ fetchImpl: makeLocalFetch({ appHandler, siteHandler }) }))
      .filter(([ok]) => !ok)).toEqual([]);
  });

  it.each(['https://example.com/', '/other', '/?changed=1', '/index.html'])(
    'rejects an unexpected cached index redirect to %s', async (location) => {
      const realApp = createStaticHandler('app');
      const appHandler = (url) => url === '/index.html'
        ? { status: 307, headers: { location }, body: '' } : realApp(url);
      const results = await checks({ fetchImpl: makeLocalFetch({ appHandler }) });
      expect(results.filter(([ok]) => !ok).map(([, name]) => name).join('\n'))
        .toContain('unexpected redirect for /index.html');
    });

  it('rejects a second redirect from the canonical app root', async () => {
    const realApp = createStaticHandler('app');
    const appHandler = (url) => ['/', '/index.html'].includes(url)
      ? { status: 307, headers: { location: '/' }, body: '' } : realApp(url);
    const results = await checks({ fetchImpl: makeLocalFetch({ appHandler }) });
    expect(results.filter(([ok]) => !ok).map(([, name]) => name).join('\n'))
      .toContain('missing assets: /index.html (307)');
  });

  it('has no broken internal links or inline scripts across all site HTML pages', () => {
    const htmls = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (name.endsWith('.html')) htmls.push(path);
      }
    };
    walk('site');
    expect(htmls.length).toBeGreaterThanOrEqual(18);
    const broken = [];
    for (const file of htmls) {
      const text = readFileSync(file, 'utf8');
      expect(text).not.toMatch(/<script\b/i);
      for (const m of text.matchAll(/(?:href|src)="([^"]+)"/g)) {
        const ref = m[1];
        if (/^(https?:|mailto:|tel:|#)/.test(ref)) continue;
        const clean = ref.split('#')[0].split('?')[0];
        if (!clean) continue;
        const target = clean.startsWith('/') ? resolve('site', clean.slice(1)) : resolve(dirname(file), clean);
        if (!existsSync(target)) broken.push(`${file} -> ${ref}`);
      }
    }
    expect(broken).toEqual([]);
  });
});
