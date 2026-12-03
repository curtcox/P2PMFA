import { describe, expect, it } from 'vitest';
import { createCronlyAdapter, verifyOnce } from '../../app/js/providers/cronly.js';
import { providerFixture, signal } from './provider-helpers.js';

const binding = { job: 'reminder', maxLimitMicrodollars: 1000 };
const at = '2026-12-04T04:00:00.000Z';
const input = { operationId: '11111111-1111-4111-8111-111111111111', at,
  definitionHash: 'sha256:original', executionLimitMicrodollars: 100 };
const once = { id: 'saved_service_receipt', at: Date.parse(at), definition_hash: input.definitionHash, execution_limit_microdollars: 100 };
const runId = 'account:reminder:once:saved_service_receipt';
const states = ['scheduled', 'dispatching', 'dispatched', 'cancelled', 'refused', 'needs_attention'];
const row = (state, run_id = ['scheduled', 'cancelled'].includes(state) ? null : runId) => ({ ...once, state, run_id });

describe('Cronly receipt progress', () => {
  it('permits forward service progress and refuses re-arming or changing terminal outcomes', () => {
    for (const before of states) {
      for (const after of states) {
        const expected = { state: before, runId: row(before).run_id };
        const verify = () => verifyOnce({ once: row(after) }, binding, expected);
        const allowed = before === 'scheduled' || before === 'dispatching' && !['scheduled', 'cancelled'].includes(after) || before === after;
        if (allowed) expect(verify()).toMatchObject({ state: after });
        else expect(verify).toThrow('does not match');
      }
    }
  });

  it('requires a run identity after dispatch starts and preserves it thereafter', () => {
    for (const state of states) {
      const started = !['scheduled', 'cancelled'].includes(state);
      for (const run of [undefined, null, '', 'other/run', 'x'.repeat(513), runId]) {
        const verify = () => verifyOnce({ once: { ...row(state), run_id: run } }, binding);
        if (started ? run === runId : run == null) expect(verify()).toMatchObject({ state });
        else expect(verify).toThrow('does not match');
      }
    }
    expect(() => verifyOnce({ once: row('dispatched', 'substituted-run') }, binding,
      { state: 'dispatching', runId })).toThrow('does not match');
    // Maximum service names can produce run IDs longer than the generic receipt token.
    const longRun = `${'a'.repeat(128)}:${'j'.repeat(64)}:once:${'i'.repeat(64)}`;
    expect(verifyOnce({ once: row('dispatched', longRun) }, binding).runId).toBe(longRun);
  });

  it('checks progress between the initial receipt and independent stored readback', async () => {
    for (const action of ['schedule', 'reconcile']) {
      for (const [before, after, changedRun] of [['dispatched', 'scheduled'], ['dispatching', 'cancelled'],
        ['refused', 'dispatched'], ['dispatched', 'dispatched', 'substituted-run']]) {
        const f = providerFixture((_url, options) => Response.json({ once: options.method === 'POST' ? row(before) : row(after, changedRun) }));
        await expect(createCronlyAdapter(binding, f)[action](input, { signal: signal() })).rejects.toThrow('does not match');
        expect(f.transport.mock.calls.map(([, options]) => options.method)).toEqual(['POST', 'GET']);
      }
      const f = providerFixture((_url, options) => Response.json({ once: row(options.method === 'POST' ? 'scheduled' : 'dispatched') }));
      await expect(createCronlyAdapter(binding, f)[action](input, { signal: signal() })).resolves.toMatchObject({ state: 'dispatched', runId });
    }
  });

  it('keeps saved progress fixed while status authorization is pending', async () => {
    const expected = { state: 'dispatched', runId }, f = providerFixture(() => Response.json({ once: row('scheduled') }));
    f.authorize.mockImplementation(async () => { expected.state = 'scheduled'; expected.runId = null; return 'Bearer test'; });
    await expect(createCronlyAdapter(binding, f).status(once.id, { signal: signal(), expected })).rejects.toThrow('does not match');
  });
});
