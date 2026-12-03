import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createProviderHttp } from '../../app/js/providers/http.js';
import { createSubethaAdapter, publicationFor, subethaBinding, verifyPublication } from '../../app/js/providers/subetha.js';
import { providerFixture, ndjson, signal } from './provider-helpers.js';

const v = JSON.parse(readFileSync(new URL('../../spec/circle-alert-vectors.json', import.meta.url))).vectors[0];
const row = { operationId: '11111111-1111-4111-8111-111111111111', queued: v.event.created, expires: v.event.expires, envelope: JSON.stringify(v.envelope) };
const binding = { topic: '@testowner/circle_alert', actorHandle: 'testowner' };
const expected = await publicationFor(row, binding);
const receipt = { ...expected, event: 'message' };
const transport = (url, options) => url.endsWith('/v1/whoami') ? Response.json({ handle: 'testowner' }) :
  options.method === 'POST' ? Response.json(receipt) : ndjson([receipt]);

describe('SubEtha provider adapter', () => {
  it('publishes one bounded ciphertext and verifies an independent stored readback', async () => {
    const f = providerFixture(transport), adapter = createSubethaAdapter(binding, f);
    expect(await adapter.publish(row, { signal: signal() })).toEqual({ outcome: 'delivered', receiptId: expected.id });
    expect(f.transport).toHaveBeenCalledTimes(3);
    const [url, options] = f.transport.mock.calls[1];
    expect(url).toBe('https://subetha.us/'); expect(JSON.parse(options.body)).toEqual(expected);
    expect(options).toMatchObject({ redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', headers: { 'Idempotency-Key': row.operationId } });
    expect(JSON.stringify(f.journal)).not.toContain(row.envelope);
    expect(JSON.stringify(f.journal)).not.toContain('invented-test-token');
    expect(await adapter.reconcile(row, { signal: signal() })).toEqual({ outcome: 'delivered', receiptId: expected.id });
  });

  it('pins deterministic message identity to the intent and rejects changed or executable fields', async () => {
    expect(await publicationFor(row, binding)).toEqual(expected);
    expect((await publicationFor({ ...row, operationId: '22222222-2222-4222-8222-222222222222' }, binding)).id).not.toBe(expected.id);
    for (const edit of [{ id: 'other' }, { topic: '@other/topic' }, { time: expected.time + 1 }, { expires: expected.expires - 1 },
      { message: 'rewritten' }, { event: 'open' }, { actions: [] }, { route: { mode: 'all', allow: ['sms'] } }]) {
      expect(() => verifyPublication({ ...receipt, ...edit }, expected)).toThrow();
    }
    for (const topic of ['https://evil.invalid', '//evil.invalid', '@owner/x?x=1', '@owner/a/b', 't_aaaaaaaaaaaaaaaaaaaaaaaaaa']) {
      expect(() => subethaBinding({ topic, actorHandle: 'testowner' })).toThrow();
    }
  });

  it('requires POST and readback agreement and never treats a missing message as safe absence', async () => {
    const f = providerFixture((url, opts) => url.endsWith('/v1/whoami') ? transport(url, opts) : opts.method === 'POST' ? Response.json(receipt) : ndjson([]));
    const adapter = createSubethaAdapter(binding, f);
    await expect(adapter.publish(row, { signal: signal() })).rejects.toThrow('not confirmed');
    expect(await adapter.reconcile(row, { signal: signal() })).toEqual({ outcome: 'unknown' });
    f.transport.mockImplementation((url, opts) => url.endsWith('/v1/whoami') ? transport(url, opts) : ndjson([receipt, receipt]));
    await expect(adapter.reconcile(row, { signal: signal() })).rejects.toThrow('Conflicting');
  });

  it('applies the same topic and batch bounds to publish readback and reconciliation', async () => {
    for (const batch of [[receipt, { ...receipt, id: 'other', topic: '@other/topic' }],
      [receipt, ...Array.from({ length: 200 }, () => ({ event: 'open' }))]]) {
      const f = providerFixture((url, opts) => url.endsWith('/v1/whoami') ? transport(url, opts)
        : opts.method === 'POST' ? Response.json(receipt) : ndjson(batch));
      const adapter = createSubethaAdapter(binding, f);
      await expect(adapter.publish(row, { signal: signal() })).rejects.toThrow();
      await expect(adapter.reconcile(row, { signal: signal() })).rejects.toThrow();
    }
  });

  it('keeps the encrypted bytes and idempotency key fixed while authorization is pending', async () => {
    const outgoing = { ...row }, f = providerFixture(transport);
    f.authorize.mockImplementation(async () => {
      outgoing.operationId = '22222222-2222-4222-8222-222222222222';
      outgoing.envelope = 'changed'; outgoing.queued += 1;
      return 'Bearer invented-test-token';
    });
    await expect(createSubethaAdapter(binding, f).publish(outgoing, { signal: signal() }))
      .resolves.toEqual({ outcome: 'delivered', receiptId: expected.id });
    expect(f.transport.mock.calls[1][1].headers['Idempotency-Key']).toBe(row.operationId);
    expect(JSON.parse(f.transport.mock.calls[1][1].body)).toEqual(expected);
  });

  it('refuses account changes before publishing and keeps lost replies uncertain', async () => {
    const f = providerFixture(() => Response.json({ handle: 'other' }));
    await expect(createSubethaAdapter(binding, f).publish(row, { signal: signal() })).rejects.toThrow('account changed');
    expect(f.transport).toHaveBeenCalledTimes(1);
    f.transport.mockImplementation((url, opts) => { if (opts.method === 'POST') throw new Error('lost reply'); return transport(url, opts); });
    await expect(createSubethaAdapter(binding, f).publish(row, { signal: signal() })).rejects.toThrow('lost reply');
    expect(await createSubethaAdapter(binding, f).reconcile(row, { signal: signal() })).toMatchObject({ outcome: 'delivered' });
  });

  it('requires explicit consent and does not dispatch after stop', async () => {
    const sent = vi.fn();
    const disabled = createSubethaAdapter(binding, { authorize: async () => 'Bearer test', transport: sent });
    await expect(disabled.publish(row, { signal: signal() })).rejects.toMatchObject({ name: 'AbortError' }); expect(sent).not.toHaveBeenCalled();
    const f = providerFixture(transport);
    let release, ready;
    const waiting = new Promise(resolve => { ready = resolve; });
    f.authorize.mockImplementation(() => { ready(); return new Promise(resolve => { release = resolve; }); });
    const pending = createSubethaAdapter(binding, f).publish(row, { signal: signal() });
    await waiting; f.controls.stopAll(); release('Bearer test');
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' }); expect(f.transport).not.toHaveBeenCalled();
  });

  it('bounds replies, rejects redirects and errors without exposing provider response text', async () => {
    for (const response of [new Response('sensitive-provider-message', { status: 403 }), Response.json({ handle: 'testowner' }, { status: 202 }),
      new Response('x'.repeat(16385), { headers: { 'Content-Type': 'application/json' } }), new Response('{', { headers: { 'Content-Type': 'application/json' } }),
      new Response('data', { headers: { 'Content-Type': 'text/html' } })]) {
      const f = providerFixture(() => response);
      await expect(createSubethaAdapter(binding, f).publish(row, { signal: signal() })).rejects.not.toThrow('sensitive-provider-message');
    }
    const f = providerFixture(transport), request = createProviderHttp('subetha', f);
    await expect(request('https://evil.invalid/', { signal: signal() })).rejects.toThrow('destination');
    expect(f.transport).not.toHaveBeenCalled();
    const redirect = Response.json({ handle: 'testowner' }); Object.defineProperty(redirect, 'redirected', { value: true });
    f.transport.mockImplementation(() => redirect);
    await expect(request('/v1/whoami', { signal: signal() })).rejects.toThrow('destination');
  });

  it('aborts a hanging body read and suppresses late replies', async () => {
    const controller = new AbortController(); let reading;
    const waiting = new Promise(resolve => { reading = resolve; });
    const f = providerFixture(() => new Response(new ReadableStream({ start() { reading(); } }), { headers: { 'Content-Type': 'application/json' } }));
    const pending = createSubethaAdapter(binding, f).publish(row, { signal: controller.signal });
    await waiting; controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('polls messages for a separate reader handle, skips control frames and rejects wrong topics or oversized batches', async () => {
    const readerBinding = { topic: '@testowner/circle_alert', actorHandle: 'testreader' };
    const f = providerFixture(url => url.endsWith('/v1/whoami')
      ? Response.json({ handle: 'testreader' })
      : ndjson([{ event: 'open', topic: readerBinding.topic }, receipt]));
    const reader = createSubethaAdapter(readerBinding, f);
    expect(await reader.poll({ signal: signal() })).toEqual([{ id: receipt.id, envelope: row.envelope }]);

    f.transport.mockImplementation(url => url.endsWith('/v1/whoami')
      ? Response.json({ handle: 'testreader' })
      : ndjson([{ ...receipt, topic: '@other/topic' }]));
    await expect(reader.poll({ signal: signal() })).rejects.toThrow('does not match this topic');

    f.transport.mockImplementation(url => url.endsWith('/v1/whoami')
      ? Response.json({ handle: 'testreader' })
      : ndjson(Array.from({ length: 201 }, () => ({ event: 'open', topic: readerBinding.topic }))));
    await expect(reader.poll({ signal: signal() })).rejects.toThrow('Too many');
  });
});
