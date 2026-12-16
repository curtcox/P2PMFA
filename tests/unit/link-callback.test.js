import { describe, expect, it } from 'vitest';
import { createCallbacks } from 'fragment-kit/core/callbacks.js';
import { buildSignCallbackUrl, captureLinkCallback, clearPendingSignCallback, takePendingSignCallback } from '../../app/js/link-callback.js';

function memoryStorage() {
  const map = new Map();
  return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
}

function fakeBrowser(href) {
  let current = new URL(href);
  const replaced = [];
  const location = {
    get href() { return current.href; },
    get hash() { return current.hash; },
    get origin() { return current.origin; },
  };
  const history = {
    state: null,
    replaceState(_state, _title, next) {
      current = new URL(next, current.href);
      replaced.push(current.href);
    },
  };
  return { location, history, replaced };
}

describe('#r1. return-URL callbacks on #/sign-link', () => {
  it('strips query params immediately and completes a round trip accepted by Fragment Kit', () => {
    clearPendingSignCallback();
    const caller = createCallbacks({ config: { storagePrefix: 'test-app:' }, storage: memoryStorage() });
    const cid = 'AAAAAAAFaGVsbG8';
    const req = caller.request(`https://app.p2pmfa.org/#/sign-link?cid=${cid}`, {
      verb: 'sign',
      returnUrl: 'https://pages.example/doc',
    });
    const browser = fakeBrowser(req.href);
    expect(captureLinkCallback(browser)).toBeNull();
    expect(browser.location.href).toBe(`https://app.p2pmfa.org/#/sign-link?cid=${cid}`);
    expect(browser.replaced).toEqual([`https://app.p2pmfa.org/#/sign-link?cid=${cid}`]);

    const taken = takePendingSignCallback(`#/sign-link?cid=${cid}`);
    expect(taken).toMatchObject({ return: 'https://pages.example/doc', state: req.state, verb: 'sign', origin: 'https://pages.example' });
    expect(takePendingSignCallback(`#/sign-link?cid=${cid}`)).toBeNull();

    const okUrl = new URL(buildSignCallbackUrl(taken, 'https://app.p2pmfa.org', { ok: { cid, token: 'P2PMFA-LINK1.sample' } }));
    expect(okUrl.origin + okUrl.pathname).toBe('https://pages.example/doc');
    expect(caller.accept(okUrl.hash)).toEqual({
      from: 'https://app.p2pmfa.org',
      verb: 'sign',
      result: { ok: { cid, token: 'P2PMFA-LINK1.sample' } },
    });
  });

  it('supports explicit cancellation and defaults an omitted verb to sign', () => {
    clearPendingSignCallback();
    const caller = createCallbacks({ config: { storagePrefix: 'test-app:' }, storage: memoryStorage() });
    const req = caller.request('https://app.p2pmfa.org/#/sign-link', { returnUrl: 'https://pages.example/' });
    const browser = fakeBrowser(req.href);
    expect(captureLinkCallback(browser)).toBeNull();
    const taken = takePendingSignCallback('#/sign-link');
    const cancelUrl = new URL(buildSignCallbackUrl(taken, 'https://app.p2pmfa.org', { cancelled: true }));
    expect(caller.accept(cancelUrl.hash)).toEqual({
      from: 'https://app.p2pmfa.org',
      verb: 'sign',
      result: { cancelled: true },
    });
  });

  it('strips parameters and fails visibly for invalid params, unsupported verbs or other routes', () => {
    clearPendingSignCallback();
    const state = 'n4bd2OspS7vVsEZr8Hc7Qw';
    for (const [href, expected] of [
      [`https://app.p2pmfa.org/?return=http://evil.example/&state=${state}&verb=sign#/sign-link`, /HTTPS/i],
      [`https://app.p2pmfa.org/?return=https%3A%2F%2Fpages.example%2F&state=short&verb=sign#/sign-link`, /state/i],
      [`https://app.p2pmfa.org/?return=https%3A%2F%2Fpages.example%2F&state=${state}&verb=publish#/sign-link`, /does not support/i],
      [`https://app.p2pmfa.org/?return=https%3A%2F%2Fpages.example%2F&state=${state}&verb=sign#/check`, /Only the signed-link screen/i],
    ]) {
      const browser = fakeBrowser(href);
      const issue = captureLinkCallback(browser);
      expect(issue?.error?.message, href).toMatch(expected);
      expect(new URL(browser.location.href).search).toBe('');
      expect(takePendingSignCallback(browser.location.hash)).toBeNull();
    }
  });

  it('drops an unconsumed callback when navigating to another route', () => {
    clearPendingSignCallback();
    const state = 'n4bd2OspS7vVsEZr8Hc7Qw';
    const first = fakeBrowser(`https://app.p2pmfa.org/?return=https%3A%2F%2Fpages.example%2F&state=${state}&verb=sign#/sign-link`);
    expect(captureLinkCallback(first)).toBeNull();
    const moved = fakeBrowser('https://app.p2pmfa.org/#/');
    expect(captureLinkCallback(moved)).toBeNull();
    expect(takePendingSignCallback('#/sign-link')).toBeNull();
  });
});
