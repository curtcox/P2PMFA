import { describe, expect, it, vi } from 'vitest';
import { createCronlyAdapter, cronlyBinding, verifyOnce, verifyQuote } from '../../app/js/providers/cronly.js';
import { providerFixture, signal } from './provider-helpers.js';

const binding = { job: 'phase2-reminder', maxLimitMicrodollars: 50000 };
const at = '2026-12-03T04:00:00.000Z';
const operationId = '11111111-1111-4111-8111-111111111111';
const quoteReply = { definition_hash: 'sha256:abcdef0123456789', execution_quote_microdollars: 1500 };
const scheduledOnce = { id: 'once_01JTEST', job: 'phase2-reminder', at: Date.parse(at), execution_limit_microdollars: 1500, definition_hash: quoteReply.definition_hash, state: 'scheduled', run_id: null };

function cronlyTransport(once = scheduledOnce) {
  let current = once;
  return (url, options) => {
    if (url.endsWith('/once?dry_run=1')) return Response.json(quoteReply);
    if (options.method === 'POST' && url.endsWith('/once')) return Response.json({ once: current });
    if (options.method === 'DELETE' && url.endsWith(`/once/${current.id}`)) {
      current = { ...current, state: 'cancelled' };
      return Response.json({ once: current });
    }
    if (options.method === 'GET' && url.endsWith(`/once/${current.id}`)) return Response.json({ once: current });
    return new Response('not found', { status: 404 });
  };
}

describe('Cronly provider adapter', () => {
  it('quotes, schedules with idempotency and readback, reads status, and confirms cancellation', async () => {
    const f = providerFixture(cronlyTransport()), adapter = createCronlyAdapter(binding, f);
    const quote = await adapter.quote({ at, input: { case: 'unit' } }, { signal: signal() });
    expect(quote).toEqual({ definitionHash: quoteReply.definition_hash, executionQuoteMicrodollars: 1500 });

    const scheduled = await adapter.schedule({
      operationId, at, input: { case: 'unit' },
      definitionHash: quote.definitionHash, executionLimitMicrodollars: quote.executionQuoteMicrodollars,
    }, { signal: signal() });
    expect(scheduled).toEqual({ outcome: 'scheduled', onceId: scheduledOnce.id, state: 'scheduled', at, runId: null });
    const [postUrl, postOpts] = f.transport.mock.calls[1];
    expect(postUrl).toBe('https://cronly.org/api/jobs/phase2-reminder/once');
    expect(postOpts).toMatchObject({
      method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { 'Idempotency-Key': operationId },
    });
    expect(JSON.parse(postOpts.body)).toEqual({
      at, input: { case: 'unit' }, definition_hash: quote.definitionHash, execution_limit_microdollars: 1500,
    });
    expect(f.transport.mock.calls[2][0]).toBe(`https://cronly.org/api/jobs/phase2-reminder/once/${scheduledOnce.id}`);

    expect(await adapter.status(scheduledOnce.id, { signal: signal() })).toEqual({
      outcome: 'found', onceId: scheduledOnce.id, state: 'scheduled', at, runId: null,
    });
    expect(await adapter.cancel(scheduledOnce.id, { signal: signal() })).toEqual({
      outcome: 'cancelled', onceId: scheduledOnce.id, state: 'cancelled', at, runId: null,
    });
    expect(JSON.stringify(f.journal)).not.toContain('invented-test-token');
  });

  it('rejects bad jobs, timestamps, inputs, over-limit quotes and mismatched receipts', async () => {
    for (const job of ['', '../other', 'a/b', 'UPPER', 'job?x=1']) expect(() => cronlyBinding({ job })).toThrow();
    expect(() => cronlyBinding({ job: 'ok', maxLimitMicrodollars: -1 })).toThrow();
    expect(() => verifyQuote({ ...quoteReply, execution_quote_microdollars: 50001 }, cronlyBinding(binding))).toThrow('price limit');
    expect(() => verifyQuote({ ...quoteReply, definition_hash: 'short' }, cronlyBinding(binding))).toThrow();
    for (const bad of [{ id: '../escape' }, { job: 'other-job' }, { state: 'magic' }, { definition_hash: 'sha256:999999999999' }, { at: Date.parse(at) + 60000 }, { execution_limit_microdollars: 50001 }]) {
      expect(() => verifyOnce({ once: { ...scheduledOnce, ...bad } }, cronlyBinding(binding), { onceId: scheduledOnce.id, atMs: Date.parse(at), definitionHash: quoteReply.definition_hash })).toThrow();
    }
    const f = providerFixture(cronlyTransport()), adapter = createCronlyAdapter(binding, f);
    await expect(adapter.quote({ at: '2026-02-30T00:00:00.000Z' }, { signal: signal() })).rejects.toThrow('schedule time');
    await expect(adapter.quote({ at: '2026-12-03T04:00:00+02:00' }, { signal: signal() })).rejects.toThrow('schedule time');
    await expect(adapter.quote({ at, input: { pad: 'x'.repeat(600) } }, { signal: signal() })).rejects.toThrow('input');
    await expect(adapter.schedule({ operationId: 'not-a-uuid', at, definitionHash: quoteReply.definition_hash, executionLimitMicrodollars: 100 }, { signal: signal() })).rejects.toThrow();
    await expect(adapter.schedule({ operationId, at, definitionHash: quoteReply.definition_hash, executionLimitMicrodollars: 50001 }, { signal: signal() })).rejects.toThrow();
    for (const id of ['../other', '.', '..']) {
      await expect(adapter.status(id, { signal: signal() })).rejects.toThrow('reminder id');
      await expect(adapter.cancel(id, { signal: signal() })).rejects.toThrow('reminder id');
    }
    expect(f.transport).not.toHaveBeenCalled();
  });

  it('requires complete numeric receipts and preserves actual service lifecycle states', async () => {
    const config = cronlyBinding(binding);
    for (const field of ['at', 'definition_hash', 'execution_limit_microdollars']) {
      const incomplete = { ...scheduledOnce }; delete incomplete[field];
      expect(() => verifyOnce({ once: incomplete }, config)).toThrow();
    }
    for (const atValue of [at, null, -1, 1.5, 8640000000000001]) {
      expect(() => verifyOnce({ once: { ...scheduledOnce, at: atValue } }, config)).toThrow();
    }
    const changedLimit = providerFixture(cronlyTransport({ ...scheduledOnce, execution_limit_microdollars: 1600 }));
    await expect(createCronlyAdapter(binding, changedLimit).schedule({ operationId, at,
      definitionHash: quoteReply.definition_hash, executionLimitMicrodollars: 1500 }, { signal: signal() })).rejects.toThrow('does not match');
    for (const state of ['scheduled', 'dispatching', 'dispatched', 'cancelled', 'refused', 'needs_attention']) {
      const f = providerFixture(cronlyTransport({ ...scheduledOnce, state, run_id: ['scheduled', 'cancelled'].includes(state) ? null : 'account:phase2-reminder:once:once_01JTEST' }));
      const result = await createCronlyAdapter(binding, f).schedule({ operationId, at,
        definitionHash: quoteReply.definition_hash, executionLimitMicrodollars: 1500 }, { signal: signal() });
      expect(result).toMatchObject({ outcome: state, state, at });
    }
  });

  it('requires independent readback on schedule and cancel, and never treats 404 as absence', async () => {
    const f = providerFixture((url, opts) => opts.method === 'POST' ? Response.json({ once: scheduledOnce }) : new Response('missing', { status: 404 }));
    const adapter = createCronlyAdapter(binding, f);
    await expect(adapter.schedule({ operationId, at, definitionHash: quoteReply.definition_hash, executionLimitMicrodollars: 1500 }, { signal: signal() })).rejects.toThrow('not confirmed');
    expect(await adapter.status('once_missing', { signal: signal() })).toEqual({ outcome: 'unknown', onceId: 'once_missing' });

    const unconfirmedCancel = providerFixture((url, opts) => opts.method === 'DELETE'
      ? Response.json({ once: { ...scheduledOnce, state: 'cancelled' } })
      : Response.json({ once: { ...scheduledOnce, state: 'dispatched', run_id: 'run_1' } }));
    await expect(createCronlyAdapter(binding, unconfirmedCancel).cancel(scheduledOnce.id, { signal: signal() })).rejects.toThrow('not confirmed');
  });

  it('requires explicit consent and aborts on stopAll', async () => {
    const sent = vi.fn();
    const disabled = createCronlyAdapter(binding, { authorize: async () => 'Bearer test', transport: sent });
    await expect(disabled.quote({ at }, { signal: signal() })).rejects.toMatchObject({ name: 'AbortError' });
    expect(sent).not.toHaveBeenCalled();

    const f = providerFixture(cronlyTransport());
    let release, ready;
    const waiting = new Promise(resolve => { ready = resolve; });
    f.authorize.mockImplementation(() => { ready(); return new Promise(resolve => { release = resolve; }); });
    const pending = createCronlyAdapter(binding, f).quote({ at }, { signal: signal() });
    await waiting; f.controls.stopAll(); release('Bearer test');
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(f.transport).not.toHaveBeenCalled();
  });

  it('pins cancellation to the existing definition, execution time and price limit', async () => {
    for (const changed of [{ definition_hash: 'sha256:another-definition' },
      { at: scheduledOnce.at + 1000 }, { execution_limit_microdollars: 1600 }]) {
      for (const changeOn of ['DELETE', 'readback']) {
        let deleted = false;
        const f = providerFixture((_url, opts) => {
          const change = changeOn === 'DELETE' ? opts.method === 'DELETE' : deleted;
          const value = { ...scheduledOnce, ...(deleted || opts.method === 'DELETE' ? { state: 'cancelled' } : {}), ...(change ? changed : {}) };
          if (opts.method === 'DELETE') deleted = true;
          return Response.json({ once: value });
        });
        await expect(createCronlyAdapter(binding, f).cancel(scheduledOnce.id, { signal: signal() })).rejects.toThrow('does not match');
      }
    }
  });

  it('does not request cancellation when the existing reminder cannot be verified', async () => {
    for (const response of [() => new Response(null, { status: 404 }),
      () => Response.json({ once: { ...scheduledOnce, definition_hash: undefined } })]) {
      const f = providerFixture(response);
      await expect(createCronlyAdapter(binding, f).cancel(scheduledOnce.id, { signal: signal() })).rejects.toThrow();
      expect(f.transport.mock.calls.map(([, opts]) => opts.method)).toEqual(['GET']);
    }
  });
});
