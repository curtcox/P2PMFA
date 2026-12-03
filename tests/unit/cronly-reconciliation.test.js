import { describe, expect, it } from 'vitest';
import { createCronlyAdapter } from '../../app/js/providers/cronly.js';
import { providerFixture, signal } from './provider-helpers.js';

const binding = { job: 'reminder', maxLimitMicrodollars: 50000 };
const input = { operationId: '11111111-1111-4111-8111-111111111111', at: '2026-12-03T04:00:00.000Z',
  input: { case: 'private-test-input' }, definitionHash: 'sha256:abcdef0123456789', executionLimitMicrodollars: 1500 };
// Metadata returned by the pinned real Worker, including a numeric UTC timestamp.
const once = { id: 'an_opaque_service_receipt', at: Date.parse(input.at), state: 'scheduled',
  definition_hash: input.definitionHash, execution_limit_microdollars: 1500 };
const quote = { definition_hash: input.definitionHash, execution_quote_microdollars: 1500 };
const reply = () => Response.json({ once });

describe('Cronly lost-reply reconciliation', () => {
  it('recovers acceptance with a keyed dry run and independent readback, without scheduling again', async () => {
    let accepted = false;
    const f = providerFixture((url, opts) => {
      if (opts.method === 'GET') return reply();
      if (url.endsWith('?dry_run=1')) return accepted ? reply() : Response.json(quote);
      accepted = true; throw new Error('Invented lost scheduling reply');
    });
    const adapter = createCronlyAdapter(binding, f);
    await expect(adapter.schedule(input, { signal: signal() })).rejects.toThrow('lost scheduling reply');
    const recovered = await createCronlyAdapter(binding, f).reconcile(input, { signal: signal() });
    expect(recovered).toEqual({ outcome: 'scheduled', onceId: once.id, at: input.at, state: 'scheduled', runId: null });
    expect(f.transport.mock.calls.map(([url, opts]) => [opts.method, url])).toEqual([
      ['POST', 'https://cronly.org/api/jobs/reminder/once'],
      ['POST', 'https://cronly.org/api/jobs/reminder/once?dry_run=1'],
      ['GET', `https://cronly.org/api/jobs/reminder/once/${once.id}`],
    ]);
    expect(f.transport.mock.calls[1][1].headers['Idempotency-Key']).toBe(input.operationId);
    expect(f.transport.mock.calls[1][1].body).toBe(f.transport.mock.calls[0][1].body);
    expect(JSON.stringify(f.journal)).not.toContain('private-test-input');
  });

  it('leaves missing, pruned and expired results unknown without creating a reminder', async () => {
    const f = providerFixture(() => Response.json(quote));
    expect(await createCronlyAdapter(binding, f).reconcile(input, { signal: signal() })).toEqual({ outcome: 'unknown' });
    expect(f.transport).toHaveBeenCalledTimes(1);
    expect(f.transport.mock.calls[0][0]).toContain('?dry_run=1');
    f.transport.mockImplementation((url, opts) => opts.method === 'POST' ? reply() : new Response(null, { status: 404 }));
    expect(await createCronlyAdapter(binding, f).reconcile(input, { signal: signal() })).toEqual({ outcome: 'unknown' });
    // An expired unknown intent can be rejected by the server's future-time check.
    f.transport.mockImplementation(() => Response.json({ code: 'invalid_once_time' }, { status: 400 }));
    await expect(createCronlyAdapter(binding, f).reconcile(input, { signal: signal() })).rejects.toThrow('not confirmed');
    expect(f.transport.mock.calls.every(([url, opts]) => opts.method === 'GET' || url.endsWith('?dry_run=1'))).toBe(true);
  });

  it('refuses conflicting intent, incomplete metadata, mismatched readback and invalid quotes', async () => {
    for (const value of [{ once: null }, { once: { ...once, at: undefined } }, {},
      { ...quote, execution_quote_microdollars: 50001 }]) {
      const f = providerFixture(() => Response.json(value));
      await expect(createCronlyAdapter(binding, f).reconcile(input, { signal: signal() })).rejects.toThrow();
      expect(f.transport).toHaveBeenCalledTimes(1);
    }
    for (const changed of [{ id: 'another_receipt' }, { at: once.at + 1000 },
      { definition_hash: 'sha256:different' }, { execution_limit_microdollars: 1600 }]) {
      const f = providerFixture((url, opts) => opts.method === 'POST' ? reply() : Response.json({ once: { ...once, ...changed } }));
      await expect(createCronlyAdapter(binding, f).reconcile(input, { signal: signal() })).rejects.toThrow('does not match');
    }
    const conflict = providerFixture(() => Response.json({ code: 'idempotency_conflict' }, { status: 409 }));
    await expect(createCronlyAdapter(binding, conflict).reconcile(input, { signal: signal() })).rejects.toThrow('not confirmed');
    expect(conflict.transport).toHaveBeenCalledTimes(1);
  });

  it('preserves terminal outcomes and refuses reconciliation after sharing stops', async () => {
    for (const state of ['dispatched', 'cancelled', 'refused', 'needs_attention']) {
      const f = providerFixture(() => Response.json({ once: { ...once, state, run_id: state === 'cancelled' ? null : 'account:reminder:once:an_opaque_service_receipt' } }));
      expect(await createCronlyAdapter(binding, f).reconcile(input, { signal: signal() })).toMatchObject({ outcome: state, state });
    }
    const f = providerFixture(reply);
    f.controls.stopAll();
    await expect(createCronlyAdapter(binding, f).reconcile(input, { signal: signal() })).rejects.toMatchObject({ name: 'AbortError' });
    expect(f.transport).not.toHaveBeenCalled();
  });
});
