import { expect, it, vi } from 'vitest';
import { verifySetup, bindingResource, bindingGrants, verifiesBindingConnection, verifySaved, verifyRelease, createAccountCircle } from './account-circle.js';
import { verifyCirclePolicy } from './circle-policy.js';

const now = Date.now();
const setup = { version: 1, service: 'hashbin.org', binding: '00000000-0000-4000-8000-000000000001', gate: 'gate_0123456789ABCDEF',
  account_id: 'hashbin-owner', dba_account: 'dba-owner', issuer: 'https://devicebasedauth.org', price_microdollars: 100, scopes: ['content:write', 'content:extend'] };
const draft = () => ({ version: 1, id: setup.binding, gate: setup.gate, account: setup.dba_account, service_account: setup.account_id,
  issuer: setup.issuer, price_microdollars: setup.price_microdollars, scopes: setup.scopes });
const active = () => ({ ...draft(), state: 'active', created_at: now - 1000, provider_created_at: now - 990, checked_at: now, released_at: null });
const saved = () => ({ version: 1, account_id: setup.account_id, local: true, resource: bindingResource(setup), draft: draft(), binding: active() });
const review = () => ({ ...saved(), provider: { account: setup.dba_account, checked_at: now, release: null,
  binding: { id: setup.binding, gate: setup.gate, audience: 'hashbin.org', service_account: setup.account_id, state: 'active', created_at: now - 990, released_at: null } } });
const connection = mode => { const grants = bindingGrants(setup, mode); return { audiences: [...new Set(grants.map(g => g.audience))], grants: grants.map(({ audience: _a, ...g }) => g) }; };

it('accepts only the public metadata shape and never takes an imported destination', () => {
  expect(verifySetup(setup)).toEqual(setup);
  for (const bad of [{ ...setup, token: 'secret' }, { ...setup, issuer: 'https://evil.invalid' }, { ...setup, issuer: 'https://devicebasedauth.org/path' },
    { ...setup, scopes: ['session'] }, { ...setup, price_microdollars: 10001 }, { ...setup, account_id: 'owner?a=1' }, { ...setup, gate: 'gate_*' }]) expect(() => verifySetup(bad)).toThrow();
  const local = { ...setup, issuer: 'http://localhost:1234' };
  expect(() => verifySetup(local)).toThrow(); expect(verifySetup(local, { allowLocal: true })).toEqual(local);
  expect(() => verifySetup({ ...setup, issuer: 'http://elsewhere:1234' }, { allowLocal: true })).toThrow();
});
it('separates read-only review from one-use activation and update; rejects broad grants', () => {
  for (const mode of ['setup', 'review', 'check']) {
    const c = connection(mode); expect(verifiesBindingConnection(c, setup, mode)).toBe(true);
    for (const change of [g => { g.actions.push('hashbin:session'); }, g => { g.resources = ['*']; }, g => { g.limits.spend_usd_per_month = 1; },
      g => { delete g.limits.uses; }, g => { g.limits.uses.count++; }, g => { g.require = { gates: [] }; }]) {
      const bad = structuredClone(c); change(bad.grants[0]); expect(verifiesBindingConnection(bad, setup, mode)).toBe(false);
    }
  }
  expect(connection('review').grants).toHaveLength(1);
  expect(connection('check').grants[1].actions).toEqual(['hashbin:circle:check']);
  expect(connection('setup').grants[1].limits.uses).toEqual({ count: 1, per: 'total' });
});
it('pins every account, gate, issuer, original price and state progression', () => {
  const value = saved(); expect(verifySaved(value, setup, value.binding)).toEqual(value);
  for (const [key, bad] of [['account', 'other'], ['gate', 'gate_OTHER0000'], ['issuer', 'https://evil.invalid'], ['price_microdollars', 99], ['provider_created_at', 1], ['checked_at', 1]]) {
    const changed = structuredClone(value); changed.binding[key] = bad; expect(() => verifySaved(changed, setup, value.binding)).toThrow();
  }
  const released = { ...value.binding, state: 'released', released_at: now };
  expect(() => verifySaved(value, setup, released)).toThrow();
  expect(() => verifySaved({ ...value, local: false }, setup)).toThrow();
});
it('accepts exact full-day release timing but local elapsed time alone never becomes release', () => {
  const value = review(); value.provider.release = { id: 'change_exact', kind: 'detach-service', status: 'waiting', requested_at: now - 10,
    announced_at: now - 5, effective_at: now - 5 + 86400000, delivery_failed: false };
  expect(verifyRelease(value, setup, active(), now, now).release.effective_at).toBe(now - 5 + 86400000);
  for (const mutate of [v => { v.provider.release.effective_at--; }, v => { v.provider.release.kind = 'remove-member'; },
    v => { v.provider.account = 'other'; }, v => { delete v.provider.release; }, v => { v.provider.binding.created_at--; }]) {
    const bad = structuredClone(value); mutate(bad); expect(() => verifyRelease(bad, setup, active(), now, now)).toThrow();
  }
  expect(() => verifyRelease(value, setup, active(), now + 86400000, now + 86400000)).toThrow();
  const announcing = structuredClone(value); Object.assign(announcing.provider.release, { status: 'announcing', announced_at: null, effective_at: null });
  expect(verifyRelease(announcing, setup, active(), now, now).release.status).toBe('announcing');
});
it('pins request bytes before async consent and durable claim; refuses redirect and unknown success', async () => {
  let release, seen; const queued = new Promise(resolve => { release = resolve; });
  const request = vi.fn(async (url, options) => { seen = { url, options }; return Response.json((({ version: _v, local: _l, ...v }) => v)(saved()), { headers: { 'Cache-Control': 'no-store' } }); });
  const controls = { run: async (_f, work) => { await queued; return work({ signal: new AbortController().signal }); } };
  const row = structuredClone(setup), beforeDispatch = vi.fn();
  const result = createAccountCircle({ request, controls }).call(row, 'activate', { signal: new AbortController().signal, beforeDispatch });
  row.account_id = 'substituted'; row.price_microdollars = 999; release(); await result;
  expect(beforeDispatch).toHaveBeenCalledOnce(); expect(seen.options.redirect).toBe('error');
  expect(JSON.parse(seen.options.body)).toEqual({ binding: setup.binding, expected_account: setup.account_id, consent: true, max_cost_microdollars: 100 });
  expect(seen.url).toBe('https://hashbin.org/api/account/circle/activate');
  const direct = { run: (_f, work) => work({ signal: new AbortController().signal }) };
  for (const response of [Response.json(saved(), { status: 201 }), Response.json(saved(), { status: 302 }), Response.json({}, { headers: { 'Cache-Control': 'no-store' } })]) {
    await expect(createAccountCircle({ controls: direct, request: async () => response }).call(setup, 'saved', { signal: new AbortController().signal })).rejects.toThrow();
  }
  const abort = new AbortController(); abort.abort();
  await expect(createAccountCircle({ request, controls: direct }).call(setup, 'activate', { signal: abort.signal, beforeDispatch })).rejects.toThrow();
  expect(request).toHaveBeenCalledOnce();
});
it('keeps the short practice wait bound while binding policy can review a longer wait', () => {
  const value = { version: 1, account: setup.dba_account, checked_at: now, pending_change: null, pending_notice: null, cost_microdollars: 9,
    gate: { id: setup.gate, kind: 'circle', state: 'active', policy_version: 1, n: 2, min_wait_s: 3600, member_count: 2,
      approval_authority_count: 2, receiving_approver_count: 2, receiving_veto_count: 2 } };
  expect(() => verifyCirclePolicy(value, setup.gate, null, now, now)).toThrow();
  expect(verifyCirclePolicy(value, setup.gate, null, now, now, 86400).minWaitS).toBe(3600);
});
