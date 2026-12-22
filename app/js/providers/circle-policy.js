/** Aggregate DBA policy only. Every dispatch needs a fresh read, never a saved permission. */
import { boundedText } from './http.js';
import { SERVICES, audience as host, audiences } from '../services.js';
import { FEATURES } from '../disclosures.js';
import { sharing } from '../sharing.js';
import { operationGrants, operationApproval, verifiesOperationApproval } from './hashbin-operation.js';

const ORIGIN = SERVICES.dba;
const fail = () => new Error('The circle check was not confirmed. Review your circle in DBA, then connect again.');
const validGate = gate => typeof gate === 'string' && /^gate_[A-Za-z0-9]{8,64}$/.test(gate);
const keys = (value, expected) => value && !Array.isArray(value) && typeof value === 'object' && Object.keys(value).sort().join(',') === expected.split(',').sort().join(',');
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
export function circlePolicyGrant(gate) {
  if (!validGate(gate)) throw fail();
  return { audience: host('dba'), actions: ['dba:circles:read'], resources: [gate], limits: { spend_usd_per_month: 0.01 } };
}
export const circlePracticeGrants = intent => [...operationGrants(intent), circlePolicyGrant(intent.gate)];
export const circlePracticeApproval = intent => [...operationApproval(intent), (({ audience: _a, ...g }) => g)(circlePolicyGrant(intent.gate))];
export function verifiesCirclePracticeApproval(connection, intent) {
  const read = connection?.grants?.[2];
  return JSON.stringify(connection?.audiences) === audiences('hashbin', 'dba') && connection.grants.length === 3 &&
    verifiesOperationApproval({ audiences: [host('hashbin')], grants: connection.grants.slice(0, 2) }, intent) &&
    keys(read, 'actions,resources,limits') && JSON.stringify(read.actions) === '["dba:circles:read"]' &&
    JSON.stringify(read.resources) === JSON.stringify([intent.gate]) && keys(read.limits, 'spend_usd_per_month') &&
    Number.isFinite(read.limits.spend_usd_per_month) && read.limits.spend_usd_per_month >= 0 && read.limits.spend_usd_per_month <= 0.01;
}

export function verifyCirclePolicy(value, gate, expected, started, now, maxWaitS = 239) {
  const g = value?.gate;
  if (!validGate(gate) || !keys(value, 'version,account,checked_at,gate,pending_change,pending_notice,cost_microdollars') ||
      value.version !== 1 || typeof value.account !== 'string' || !/^[A-Za-z0-9:_-]{1,128}$/.test(value.account) ||
      !integer(value.checked_at, 1, Number.MAX_SAFE_INTEGER) || now < started || now - started > 10000 ||
      value.checked_at < started - 30000 || value.checked_at > now + 30000 ||
      !integer(value.cost_microdollars, 0, 10000) || value.pending_change !== null || value.pending_notice !== null ||
      !keys(g, 'id,kind,state,policy_version,n,min_wait_s,member_count,approval_authority_count,receiving_approver_count,receiving_veto_count') ||
      g.id !== gate || g.kind !== 'circle' || g.state !== 'active' || !integer(g.policy_version, 1, Number.MAX_SAFE_INTEGER) ||
      !integer(g.n, 2, 5) || !integer(g.min_wait_s, 15, maxWaitS) || !integer(g.member_count, g.n, 25) ||
      !integer(g.approval_authority_count, g.n, g.member_count) || !integer(g.receiving_approver_count, g.n, g.approval_authority_count) ||
      !integer(g.receiving_veto_count, g.receiving_approver_count, g.member_count) ||
      expected && (value.account !== expected.account || gate !== expected.gate || g.policy_version !== expected.policyVersion || g.n !== expected.n || g.min_wait_s !== expected.minWaitS)) throw fail();
  return Object.freeze({ account: value.account, gate, policyVersion: g.policy_version, n: g.n, minWaitS: g.min_wait_s,
    memberCount: g.member_count, approvalAuthorityCount: g.approval_authority_count, receivingApproverCount: g.receiving_approver_count,
    receivingVetoCount: g.receiving_veto_count, checkedAt: value.checked_at });
}

export function createCirclePolicy({ request, controls = sharing, feature = FEATURES.practicePublish }) {
  if (![FEATURES.practicePublish, FEATURES.evidencePublish, FEATURES.accountCircle].includes(feature)) throw fail();
  return Object.freeze({ async check(gate, expected, { signal }) {
    if (!validGate(gate) || !signal) throw fail();
    expected = expected && { ...expected };
    return controls.run(feature, async ({ signal: consent }) => {
      const combined = AbortSignal.any([signal, consent, AbortSignal.timeout(10000)]), started = Date.now();
      combined.throwIfAborted();
      const url = `${ORIGIN}/api/v1/circles/${gate}/policy`;
      const response = await request(url, { method: 'GET', headers: { Accept: 'application/json' }, signal: combined,
        credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer' });
      if (combined.aborted || response.status !== 200 || response.redirected || response.url && response.url !== url ||
          response.headers.get('content-type')?.split(';')[0].trim() !== 'application/json' || response.headers.get('cache-control') !== 'no-store') {
        await response.body?.cancel(); combined.throwIfAborted(); throw fail();
      }
      let value;
      try { value = JSON.parse(await boundedText(response, combined)); } catch { combined.throwIfAborted(); throw fail(); }
      combined.throwIfAborted();
      return verifyCirclePolicy(value, gate, expected, started, Date.now(), feature === FEATURES.accountCircle ? 86400 : 239);
    });
  } });
}
