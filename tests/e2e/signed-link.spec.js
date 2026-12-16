import { expect, test } from '@playwright/test';
import { createCallbacks } from 'fragment-kit/core/callbacks.js';
import vectors from '../../spec/link-vectors.json' with { type: 'json' };

// FK2: two devices with confirmed signing keys; one signs a link, the other verifies it. Nothing is sent.
const id = '05'.repeat(16), cid = vectors.cid, otherCid = cid.slice(0, -1) + 'Q';
const navigate = (page, hash) => page.evaluate(value => { location.hash = value; }, hash);
async function device(browser, role) {
  const context = await browser.newContext(), page = await context.newPage();
  const requests = []; page.on('request', request => { if (!request.url().startsWith('http://localhost:8710/')) requests.push(request.url()); });
  await page.goto('/');
  await page.evaluate(async ({ id, role }) => {
    const s = await import('/js/store.js'), p = await import('/js/core/protocol.js');
    await s.setSetting('myName', 'Test');
    await s.putPair({ id, role, name: role === 'a' ? 'Ben' : 'Ann', epoch: 0, trust: 'in-person', secret: await p.importSecret(new Uint8Array(32).fill(5)) });
  }, { id, role });
  await page.goto(`/#/p/${id}/presence-setup`);
  await page.getByTestId('presence-start').click();
  await expect(page.getByTestId('presence-own')).not.toHaveValue('');
  return { context, page, requests };
}
async function confirmedPair(browser) {
  const a = await device(browser, 'a'), b = await device(browser, 'b');
  const offerA = await a.page.getByTestId('presence-own').inputValue(), offerB = await b.page.getByTestId('presence-own').inputValue();
  for (const [d, offer] of [[a, offerB], [b, offerA]]) { await d.page.getByTestId('presence-peer').fill(offer); await d.page.getByTestId('presence-compare').click(); }
  for (const d of [a, b]) { await d.page.getByTestId('presence-agreed').check(); await d.page.getByTestId('presence-save').click(); await expect(d.page.getByTestId('presence-comparison')).toContainText('Signing keys saved'); }
  return { a, b };
}

test('a signed link verifies only on the recipient, for its own document, and says nothing about safety', async ({ browser }) => {
  const { a, b } = await confirmedPair(browser);
  try {
    await navigate(a.page, `#/sign-link?cid=${cid}`);
    await a.page.getByTestId('sign-pair').selectOption({ label: 'Ben' });
    await a.page.getByTestId('sign-review').click();
    await expect(a.page.getByTestId('sign-review-cid')).toHaveText(cid);
    await a.page.getByTestId('sign-yes').click();
    const token = await a.page.getByTestId('sign-token').inputValue();
    expect(token).toMatch(/^P2PMFA-LINK1\.[A-Za-z0-9_-]{336}$/);

    await navigate(b.page, `#/verify-link?cid=${cid}&token=${token}`);
    await expect(b.page.getByTestId('verify-result')).toHaveText('Signed for you by Ann');
    await expect(b.page.locator('main')).toContainText('It does not mean the document is safe');

    await navigate(b.page, `#/verify-link?cid=${otherCid}&token=${token}`);
    await expect(b.page.getByTestId('verify-result')).toHaveText('Could not verify');
    await expect(b.page.locator('main')).toContainText('This proof is for a different document.');

    await navigate(a.page, `#/verify-link?cid=${cid}&token=${token}`);
    await expect(a.page.getByTestId('verify-result')).toHaveText('Could not verify');
    await expect(a.page.locator('main')).toContainText('You made this proof yourself, for Ben.');

    const tampered = token.slice(0, 100) + (token[100] === 'A' ? 'B' : 'A') + token.slice(101);
    await navigate(b.page, `#/verify-link?cid=${cid}&token=${tampered}`);
    await expect(b.page.locator('main')).toContainText('It was not made for you by anyone paired on this device.');

    for (const hash of [`#/verify-link?cid=${cid}`, `#/verify-link?cid=${cid}&token=${token}&name=Ann`, `#/sign-link?cid=${cid}&to=Ben`, `#/sign-link?cid=short`]) {
      await navigate(b.page, hash);
      await expect(b.page.locator('main')).toContainText('This link could not be used');
    }
    expect([...a.requests, ...b.requests]).toEqual([]);
  } finally { await a.context.close(); await b.context.close(); }
});

function memoryStorage() {
  const map = new Map();
  return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
}

test('a #r1. return-URL callback strips params on arrival, returns a verified proof or cancellation, and rejects bad requests', async ({ browser }) => {
  const { a, b } = await confirmedPair(browser);
  const caller = createCallbacks({ config: { storagePrefix: 'test-app:' }, storage: memoryStorage() });
  try {
    const okReq = caller.request(`http://localhost:8710/#/sign-link?cid=${cid}`, { verb: 'sign', returnUrl: 'http://localhost:8711/' });
    await a.page.goto(okReq.href);
    // R1.3: query parameters stripped immediately on arrival; R1.5: nothing signed or returned on load.
    expect(new URL(a.page.url()).search).toBe('');
    await expect(a.page.locator('main')).toContainText('Opened from http://localhost:8711');
    await a.page.getByTestId('sign-pair').selectOption({ label: 'Ben' });
    await a.page.getByTestId('sign-review').click();
    await a.page.getByTestId('sign-yes').click();
    await expect(a.page.getByTestId('sign-return-ok')).toHaveText('Send proof back to http://localhost:8711');
    await a.page.getByTestId('sign-return-ok').click();
    await a.page.waitForURL(/^http:\/\/localhost:8711\/#r1\./);
    const accepted = caller.accept(new URL(a.page.url()).hash);
    expect(accepted.from).toBe('http://localhost:8710');
    expect(accepted.verb).toBe('sign');
    expect(accepted.result.ok.cid).toBe(cid);
    expect(accepted.result.ok.token).toMatch(/^P2PMFA-LINK1\.[A-Za-z0-9_-]{336}$/);

    await navigate(b.page, `#/verify-link?cid=${cid}&token=${accepted.result.ok.token}`);
    await expect(b.page.getByTestId('verify-result')).toHaveText('Signed for you by Ann');

    const cancelReq = caller.request(`http://localhost:8710/#/sign-link?cid=${cid}`, { verb: 'sign', returnUrl: 'http://localhost:8711/' });
    await a.page.goto(cancelReq.href);
    expect(new URL(a.page.url()).search).toBe('');
    await a.page.getByTestId('sign-return-cancel').click();
    await a.page.waitForURL(/^http:\/\/localhost:8711\/#r1\./);
    expect(caller.accept(new URL(a.page.url()).hash)).toEqual({
      from: 'http://localhost:8710',
      verb: 'sign',
      result: { cancelled: true },
    });

    await a.page.goto(`http://localhost:8710/?return=http%3A%2F%2Flocalhost%3A8711%2F&state=n4bd2OspS7vVsEZr8Hc7Qw&verb=publish#/sign-link?cid=${cid}`);
    expect(new URL(a.page.url()).search).toBe('');
    await expect(a.page.locator('main')).toContainText('This link could not be used');
    await expect(a.page.locator('main')).toContainText('does not support');
  } finally { await a.context.close(); await b.context.close(); }
});
