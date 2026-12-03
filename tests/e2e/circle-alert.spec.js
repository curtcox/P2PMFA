import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const { vectors } = JSON.parse(readFileSync(new URL('../../spec/circle-alert-vectors.json', import.meta.url), 'utf8'));

test('two isolated browsers encrypt and receive alerts with all transports offline', async ({ browser }) => {
  const sender = await browser.newContext(), receiver = await browser.newContext();
  try {
    const a = await sender.newPage(), b = await receiver.newPage();
    for (const page of [a, b]) {
      await page.goto('/');
      await page.evaluate(async () => {
        window.alertTest = {
          ...await import('/js/core/circle-alert.js'), ...await import('/js/core/bytes.js'),
          ...await import('/js/core/protocol.js'), seen: new Set(),
        };
      });
    }
    await sender.setOffline(true); await receiver.setOffline(true);
    // Both independent Python fixtures must work in actual browser WebCrypto.
    for (const vector of vectors) {
      const opened = await b.evaluate(async v => {
        const p = window.alertTest;
        return p.receiveCircleAlert(await p.importSecret(p.fromHex(v.secret)),
          { ...v.context, pairId: p.fromBase64Url(v.context.pairId) }, JSON.stringify(v.envelope),
          { now: () => v.event.created, claim: async id => { if (p.seen.has(id)) return false; p.seen.add(id); return true; } });
      }, vector);
      expect(opened).toEqual(vector.event);
    }
    const envelope = await a.evaluate(async v => {
      const p = window.alertTest;
      return p.sealCircleAlert(await p.importSecret(p.fromHex(v.secret)),
        { ...v.context, pairId: p.fromBase64Url(v.context.pairId) }, v.event);
    }, vectors[0]);
    const outcome = await b.evaluate(async ({ v, envelope }) => {
      const p = window.alertTest;
      const secret = await p.importSecret(p.fromHex(v.secret));
      const context = { ...v.context, pairId: p.fromBase64Url(v.context.pairId) };
      const opts = { now: () => v.event.created, claim: async id => { if (p.seen.has(id)) return false; p.seen.add(id); return true; } };
      const opened = await p.receiveCircleAlert(secret, context, envelope, opts);
      let duplicateRejected = false, reflectedRejected = false;
      try { await p.receiveCircleAlert(secret, context, envelope, opts); } catch { duplicateRejected = true; }
      try { await p.receiveCircleAlert(secret, { ...context, direction: 'b2a' }, envelope, opts); } catch { reflectedRejected = true; }
      return { opened, duplicateRejected, reflectedRejected };
    }, { v: vectors[0], envelope });
    expect(outcome.opened).toEqual({ ...vectors[0].event, id: expect.any(String) });
    expect(outcome.duplicateRejected).toBe(true);
    expect(outcome.reflectedRejected).toBe(true);
  } finally { await sender.close(); await receiver.close(); }
});
