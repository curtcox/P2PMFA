import { routeProvider } from './provider-route.js';
import { expect, test } from '@playwright/test';
import { savedAlertFixture } from './saved-alert-helpers.js';

test('disconnect during foreground decryption commits neither ciphertext nor a replay claim', async ({ page }) => {
  const f = await savedAlertFixture(page);
  const result = await page.evaluate(async f => {
    const s = await import('/js/store.js'), a = await import('/js/alert-storage.js'), d = await import('/js/alert-dispatch.js');
    const c = await import('/js/core/circle-alert.js'), i = await import('/js/alert-inbox.js');
    const pair = await s.getPair(f.pairId), channel = await a.readAlertChannel(f.handle), created = a.alertNow();
    const envelope = await c.sealCircleAlert(pair.secret, a.channelContext(channel), { created, expires: created + 600, reason: 'asked-to-wait', practice: false });
    const adapter = { binding: channel.providerBinding, poll: async () => [{ id: 'invented-transport-id', envelope }] };
    const before = await i.listAlertInbox(f.handle), controller = new AbortController();
    let started, release; const ready = new Promise(resolve => { started = resolve; });
    const decrypt = crypto.subtle.decrypt.bind(crypto.subtle);
    crypto.subtle.decrypt = async (...args) => { const bytes = await decrypt(...args); started(); await new Promise(resolve => { release = resolve; }); return bytes; };
    const pending = d.receiveIncomingAlerts(f.handle, pair.secret, adapter, { signal: controller.signal })
      .then(value => ({ value }), e => ({ name: e.name }));
    await ready; controller.abort(); release(); const outcome = await pending; crypto.subtle.decrypt = decrypt;
    const after = await i.listAlertInbox(f.handle);
    const retry = await d.receiveIncomingAlerts(f.handle, pair.secret, adapter, { signal: new AbortController().signal });
    return { before: before.length, after: after.length, outcome, received: retry.received.length };
  }, f);
  expect(result.outcome).toEqual({ name: 'AbortError' }); expect(result.after).toBe(result.before); expect(result.received).toBe(1);
});

test('cancelling a partial batch preserves earlier commits and an explicit later read deduplicates them', async ({ page }) => {
  const f = await savedAlertFixture(page);
  const result = await page.evaluate(async f => {
    const s = await import('/js/store.js'), a = await import('/js/alert-storage.js'), d = await import('/js/alert-dispatch.js');
    const c = await import('/js/core/circle-alert.js'), i = await import('/js/alert-inbox.js');
    const pair = await s.getPair(f.pairId), channel = await a.readAlertChannel(f.handle), created = a.alertNow();
    const messages = [];
    for (let n = 0; n < 2; n++) messages.push({ id: `test-${n}`, envelope: await c.sealCircleAlert(pair.secret, a.channelContext(channel),
      { created, expires: created + 600, reason: 'asked-to-wait', practice: false }) });
    const adapter = { binding: channel.providerBinding, poll: async () => messages }, controller = new AbortController();
    let started, release, count = 0; const ready = new Promise(resolve => { started = resolve; });
    const decrypt = crypto.subtle.decrypt.bind(crypto.subtle);
    crypto.subtle.decrypt = async (...args) => { const bytes = await decrypt(...args); if (++count === 2) { started(); await new Promise(resolve => { release = resolve; }); } return bytes; };
    const pending = d.receiveIncomingAlerts(f.handle, pair.secret, adapter, { signal: controller.signal }).then(() => 'unexpected', e => e.name);
    await ready; controller.abort(); release(); const outcome = await pending; crypto.subtle.decrypt = decrypt;
    const partial = await i.listAlertInbox(f.handle);
    const retry = await d.receiveIncomingAlerts(f.handle, pair.secret, adapter, { signal: new AbortController().signal });
    return { outcome, partial: partial.length, received: retry.received.length, duplicates: retry.duplicates, after: (await i.listAlertInbox(f.handle)).length };
  }, f);
  expect(result).toEqual({ outcome: 'AbortError', partial: 3, received: 1, duplicates: 1, after: 4 });
});

test('saved-route reconnect refuses wrong direction, unverified and deleted routes before any request', async ({ page, context }) => {
  const f = await savedAlertFixture(page), requests = [];
  await routeProvider(context, 'https://subetha.us/**', route => { requests.push(route.request().url()); return route.abort(); });
  const result = await page.evaluate(async f => {
    const { connectSavedAlertRoute } = await import('/js/saved-route-session.js'), a = await import('/js/alert-storage.js');
    const { sharing } = await import('/js/sharing.js'), opts = { revision: sharing.state().revision, signal: new AbortController().signal, token: `se_${'x'.repeat(40)}` };
    const errors = {};
    const attempt = async (key, purpose) => { try { await connectSavedAlertRoute(f.pairId, f.handle, purpose, opts); } catch (e) { errors[key] = e.message; } };
    await attempt('direction', 'send');
    await a.alertTransaction(state => state.put('alertChannels', { ...state.tables.alertChannels.get(f.handle.id), verified: false }));
    await attempt('unverified', 'receive');
    await a.closeAlertChannel(f.handle); await attempt('closed', 'receive');
    return errors;
  }, f);
  expect(result.direction).toContain('matching direction'); expect(result.unverified).toContain('verified route'); expect(result.closed).toContain('closed');
  expect(requests).toEqual([]);
});
