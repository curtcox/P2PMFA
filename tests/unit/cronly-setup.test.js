import { describe, expect, it } from 'vitest';
import { createCronlySetup, cronlyReminderGrants, reminderDefinitionHash, reminderDefinitions, verifyReminderDefinitions } from '../../app/js/providers/cronly-setup.js';
import { createCronlyAdapter } from '../../app/js/providers/cronly.js';
import { createDbaClient } from '../../app/js/providers/dba-frame.js';
import { providerFixture, signal } from './provider-helpers.js';

const job = 'p2pmfa-reminder', template = reminderDefinitions(job);
const definition = 'sha256:0123456789abcdef', at = '2026-12-04T04:00:00.000Z';
const reply = () => [{ name: job, value: structuredClone(template.job) }, { name: job, value: structuredClone(template.action) }];

describe('Cronly reminder setup', () => {
  it('limits DBA permissions to account summary and the named job/action, with no change or session scope', () => {
    const grants = cronlyReminderGrants(job);
    expect(grants.map(g => g.actions)).toEqual([['cronly:account:read'], ['cronly:read'], ['cronly:run']]);
    expect(grants[1].resources).toEqual([`job:${job}`, `action:${job}`]);
    expect(grants[2].resources).toEqual([`job:${job}`]);
    for (const name of ['../escape', 'job_name', 'JOB', '*', '']) expect(() => cronlyReminderGrants(name)).toThrow();
    expect(() => createDbaClient(() => ({}), { embedder: 'https://app.p2pmfa.org', audience: 'cronly.org' })).not.toThrow();
  });

  it('rejects recurring, retrying, redirected, executable or changed destinations and hidden headers', () => {
    expect(verifyReminderDefinitions(job, ...reply())).toEqual({ job });
    const changes = [
      ([j]) => { j.value.cron = '* * * * *'; }, ([j]) => { j.value.retries = 1; },
      ([j]) => { j.value.budget.month = 10001; }, ([j]) => { j.value.enabled = false; },
      ([j]) => { j.value.action = 'elsewhere'; }, ([j]) => { j.value.extra = 'not reviewed'; },
      ([, a]) => { a.value.follow_redirects = true; }, ([, a]) => { a.value.url = 'https://subetha.us/@other/topic'; },
      ([, a]) => { a.value.type = 'javascript'; }, ([, a]) => { a.value.headers.Authorization = '{{secret.token}}'; },
      ([, a]) => { a.value.headers['X-Extra'] = 'hidden'; }, ([, a]) => { a.value.body = 'plaintext'; },
    ];
    for (const change of changes) { const values = reply(); change(values); expect(() => verifyReminderDefinitions(job, ...values)).toThrow(); }
  });

  it('leaves the price Cronly shows on a job out of its definition fingerprint', async () => {
    const hash = await reminderDefinitionHash(template.job, template.action);
    expect(await reminderDefinitionHash({ ...template.job, max_run_microdollars: 79 }, template.action)).toBe(hash);
    expect(await reminderDefinitionHash({ ...template.job, retries: 1 }, template.action)).not.toBe(hash);
  });

  it('checks the account, saved definitions and both fees using non-mutating requests', async () => {
    const [j, a] = reply();
    const f = providerFixture(url => Response.json(url.endsWith('/summary') ? { site: 'cronly.org', account: 'test-account', status: 'active' }
      : url.includes('dry_run=1') ? { definition_hash: definition, execution_quote_microdollars: 100, quote_microdollars: 100 }
      : url.includes('/actions/') ? a : j));
    const setup = createCronlySetup(job, f);
    expect(await setup.identity(null, { signal: signal() })).toBe('test-account');
    await expect(setup.identity('other-account', { signal: signal() })).rejects.toThrow('account');
    expect(await setup.check({ signal: signal() })).toMatchObject({ job, definitionHash: expect.any(String) });
    expect(await setup.quote({ at, input: {} }, { signal: signal() })).toEqual({ definitionHash: definition, executionQuoteMicrodollars: 100, schedulingFeeMicrodollars: 100 });
    expect(await setup.quoteCancellation('opaque_service_receipt', { signal: signal() })).toBe(100);
    expect(f.transport.mock.calls.every(([url, opts]) => opts.method === 'GET' || url.endsWith('dry_run=1'))).toBe(true);
    for (const bad of [{}, { quote_microdollars: 10001, definition_hash: definition, execution_quote_microdollars: 100 }]) {
      f.transport.mockImplementation(() => Response.json(bad));
      await expect(setup.quote({ at, input: {} }, { signal: signal() })).rejects.toThrow();
    }
    f.transport.mockImplementation(() => Response.json({ definition_hash: 'sha256:changed', execution_quote_microdollars: 100, quote_microdollars: 100 }));
    await expect(setup.quote({ at, input: {} }, { signal: signal(), definitionHash: definition })).rejects.toThrow('definition changed');
  });

  it('allows a bounded encrypted publication while keeping unrelated input small and pins later status', async () => {
    const once = { id: 'opaque_service_receipt', at: Date.parse(at), definition_hash: definition, execution_limit_microdollars: 100, state: 'scheduled' };
    const f = providerFixture(() => Response.json({ once }));
    const adapter = createCronlyAdapter({ job }, f);
    await expect(adapter.schedule({ operationId: crypto.randomUUID(), at, input: { subetha_message: 'x'.repeat(1000) },
      definitionHash: definition, executionLimitMicrodollars: 100 }, { signal: signal() })).resolves.toMatchObject({ outcome: 'scheduled' });
    await expect(adapter.quote({ at, input: { other: 'x'.repeat(1000) } }, { signal: signal() })).rejects.toThrow('input');
    await expect(adapter.status(once.id, { signal: signal(), expected: { definitionHash: 'sha256:changed' } })).rejects.toThrow('does not match');
    once.state = 'dispatched';
    once.run_id = 'account:p2pmfa-reminder:once:opaque_service_receipt';
    await expect(adapter.cancel(once.id, { signal: signal() })).rejects.toThrow('dispatch may have started');
    expect(f.transport.mock.calls.at(-1)[1].method).toBe('GET');
  });

  it('keeps a paid action unconfirmed when its charge receipt exceeds the reviewed cap or is missing', async () => {
    const once = { id: 'opaque_service_receipt', at: Date.parse(at), definition_hash: definition, execution_limit_microdollars: 100, state: 'scheduled' };
    for (const cost_microdollars of [undefined, 10001, -1]) {
      const f = providerFixture(() => Response.json({ once, cost_microdollars }));
      const adapter = createCronlyAdapter({ job, maxOperationMicrodollars: 10000 }, f);
      await expect(adapter.schedule({ operationId: crypto.randomUUID(), at, definitionHash: definition, executionLimitMicrodollars: 100 }, { signal: signal() }))
        .rejects.toThrow('operation charge was not confirmed');
      expect(f.transport).toHaveBeenCalledTimes(1);
    }
  });
});
