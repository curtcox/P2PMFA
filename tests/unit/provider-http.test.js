import { describe, expect, it } from 'vitest';
import { createProviderHttp } from '../../app/js/providers/http.js';
import { createCronlyAdapter } from '../../app/js/providers/cronly.js';
import { providerFixture, signal } from './provider-helpers.js';

describe('provider request and receipt snapshots', () => {
  it('pins nested wire bytes before consent journaling and signing can change them', async () => {
    for (const boundary of ['journal', 'signing']) {
      const body = { input: { subetha_message: 'original encrypted bytes' } }, accepted = [200];
      const expected = JSON.stringify(body), f = providerFixture(() => Response.json({ ok: true }));
      const mutate = () => { body.input.subetha_message = 'changed'; accepted.push(202); };
      if (boundary === 'journal') {
        const run = f.controls.run;
        f.controls.run = async (...args) => { mutate(); return run(...args); };
      } else f.beforeSigning.mockImplementation(async () => mutate());
      const request = createProviderHttp('cronly', f);
      await expect(request('/api/jobs/reminder/once', { method: 'POST', body, accepted, signal: signal() })).resolves.toEqual({ ok: true });
      expect(f.transport.mock.calls[0][1].body).toBe(expected);
      expect(JSON.stringify(f.journal)).not.toContain('original encrypted bytes');
    }
  });

  it('does not let a pause for signing widen the acceptable receipt statuses', async () => {
    const accepted = [200], f = providerFixture(() => Response.json({ ok: true }, { status: 202 }));
    f.beforeSigning.mockImplementation(async () => { accepted.push(202); });
    await expect(createProviderHttp('cronly', f)('/api/dba/summary', { accepted, signal: signal() })).rejects.toThrow('not confirmed');
  });

  it('needs the signing frame and never accepts a credential from the app', async () => {
    const f = providerFixture(() => Response.json({ ok: true }));
    for (const options of [{}, { authorize: async () => 'Bearer test' }, { transport: f.transport }]) {
      expect(() => createProviderHttp('subetha', { controls: f.controls, ...options })).toThrow('Unsupported provider configuration');
    }
    await createProviderHttp('subetha', { ...f, authorize: async () => 'Bearer test' })('/v1/whoami', { signal: signal() });
    expect(new Headers(f.transport.mock.calls[0][1].headers).has('Authorization')).toBe(false);
  });

  it('rejects scalar, null and array replies and non-object inbox frames', async () => {
    for (const value of [null, true, 1, 'text', []]) {
      for (const ndjson of [false, true]) {
        const f = providerFixture(() => Response.json(value));
        await expect(createProviderHttp('subetha', f)('/v1/whoami', { ndjson, signal: signal() })).rejects.toThrow('Invalid provider reply');
      }
    }
    const f = providerFixture(() => new Response('', { headers: { 'Content-Type': 'application/x-ndjson' } }));
    expect(await createProviderHttp('subetha', f)('/@owner/topic/json?poll=1', { ndjson: true, signal: signal() })).toEqual([]);
  });

  it('pins status and pre-cancellation expectations before the first request', async () => {
    const once = { id: 'saved_service_receipt', at: Date.parse('2026-12-04T04:00:00Z'), state: 'scheduled',
      definition_hash: 'sha256:original', execution_limit_microdollars: 100 };
    for (const action of ['status', 'cancel']) {
      for (const changed of [{ definition_hash: 'sha256:substituted' }, { at: once.at + 1000 }, { execution_limit_microdollars: 200 }]) {
        const expected = { definitionHash: once.definition_hash, atMs: once.at, executionLimitMicrodollars: 100 };
        const f = providerFixture(() => Response.json({ once: { ...once, ...changed } }));
        f.beforeSigning.mockImplementation(async () => {
          Object.assign(expected, { definitionHash: changed.definition_hash ?? expected.definitionHash,
            atMs: changed.at ?? expected.atMs, executionLimitMicrodollars: changed.execution_limit_microdollars ?? expected.executionLimitMicrodollars });
        });
        await expect(createCronlyAdapter({ job: 'reminder' }, f)[action](once.id, { expected, signal: signal() })).rejects.toThrow('does not match');
        expect(f.transport.mock.calls.map(([, options]) => options.method)).toEqual(['GET']);
      }
    }
  });
});
