import { afterEach, expect, it, vi } from 'vitest';
import { circlePracticeApproval, verifiesCirclePracticeApproval, verifyCirclePolicy, createCirclePolicy } from '../../app/js/providers/circle-policy.js';
import { newPracticeIntent } from '../../app/js/providers/hashbin-practice.js';
import { operationApproval } from '../../app/js/providers/hashbin-operation.js';

const gate = 'gate_0123456789ABCDEF';
const policy = () => ({ version: 1, account: 'alice', checked_at: Date.now(), cost_microdollars: 9, pending_change: null, pending_notice: null,
  gate: { id: gate, kind: 'circle', state: 'active', policy_version: 3, n: 2, min_wait_s: 30, member_count: 2,
    approval_authority_count: 2, receiving_approver_count: 2, receiving_veto_count: 2 } });
const check = (value, expected) => verifyCirclePolicy(value, gate, expected, Date.now(), Date.now());
afterEach(() => vi.restoreAllMocks());
it('requires only the exact-circle read in addition to the original practice permissions', async () => {
  const intent = { ...await newPracticeIntent(gate, 'test'), operationVersion: 1 };
  const connection = { audiences: ['hashbin.org', 'devicebasedauth.org'], grants: circlePracticeApproval(intent) };
  expect(connection.grants.slice(0, 2)).toEqual(operationApproval(intent));
  expect(verifiesCirclePracticeApproval(connection, intent)).toBe(true);
  for (const edit of [c => c.audiences.push('cronly.org'), c => c.grants.push(c.grants[2]), c => c.grants[2].actions.push('dba:session'),
    c => c.grants[2].resources = ['*'], c => c.grants[2].limits.spend_usd_per_month = 0.02, c => delete c.grants[2].limits,
    c => c.grants[2].require = {}, c => c.grants[2].limits.uses = { count: 1, per: 'total' }]) {
    const changed = structuredClone(connection); edit(changed); expect(verifiesCirclePracticeApproval(changed, intent)).toBe(false);
  }
});
it('rejects inactive, unavailable, pending, malformed, private or insufficient policy snapshots', () => {
  // Freeze the clock: the ±30001 ms skew cases are one millisecond from the limit.
  vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 5, 12));
  const expected = check(policy()); expect(expected).toMatchObject({ account: 'alice', gate, policyVersion: 3, n: 2, minWaitS: 30 });
  for (const edit of [v => v.account = 'bob', v => v.gate.id = 'gate_other123', v => v.gate.state = 'deleted', v => v.gate.kind = 'owner',
    v => v.gate.policy_version++, v => v.gate.n = 1, v => v.gate.min_wait_s = 14, v => v.gate.min_wait_s = 240,
    v => v.gate.approval_authority_count = 1, v => v.gate.receiving_approver_count = 1, v => v.gate.receiving_veto_count = 1,
    v => v.gate.member_count = 26, v => v.pending_change = { status: 'waiting' }, v => v.pending_notice = {},
    v => v.gate.members = [], v => v.cost_microdollars = -1, v => delete v.gate.n, v => v.version = 2,
    v => v.checked_at -= 30001, v => v.checked_at += 30001]) {
    const changed = policy(); edit(changed); expect(() => check(changed, expected)).toThrow('circle check');
  }
  expect(() => verifyCirclePolicy(policy(), gate, null, Date.now() + 1, Date.now())).toThrow();
});
it('bounds requests, rejects stale/redirected replies and aborts late results after a stop', async () => {
  const controller = new AbortController(), signal = controller.signal;
  const request = vi.fn(async () => Response.json(policy(), { headers: { 'Cache-Control': 'no-store' } }));
  const controls = { run: async (feature, work) => { expect(feature).toBe('practice-publish'); return work({ signal }); } };
  const adapter = createCirclePolicy({ request, controls });
  expect(await adapter.check(gate, null, { signal })).toMatchObject({ policyVersion: 3 });
  expect(request.mock.calls[0][0]).toBe(`https://devicebasedauth.org/api/v1/circles/${gate}/policy`);
  expect(request.mock.calls[0][1]).toMatchObject({ method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error' });
  for (const response of [Response.json(policy()), Response.json(policy(), { status: 403 }), new Response('x'.repeat(16385), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })]) {
    request.mockResolvedValueOnce(response); await expect(adapter.check(gate, null, { signal })).rejects.toThrow();
  }
  request.mockImplementationOnce(async () => { controller.abort(); return Response.json(policy(), { headers: { 'Cache-Control': 'no-store' } }); });
  await expect(adapter.check(gate, null, { signal })).rejects.toMatchObject({ name: 'AbortError' });
});
