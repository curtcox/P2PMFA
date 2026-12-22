/** Read aggregate DBA policy with one exact-gate device grant; never grant action powers. */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createCirclePolicy } from '../app/js/providers/circle-policy.js';
import { SERVICES, audience } from '../app/js/services.js';

export async function verifyCirclePolicy(api, sites, dbaDir, gate, owner, helpers) {
  const sdk = await import(pathToFileURL(`${dbaDir}/packages/verify/src/index.js`).href);
  const keys = await sdk.generateKeyPair(false), publicJwk = await sdk.exportPublicJwk(keys.publicKey);
  const request = await sdk.signJws({ typ: 'dba-enroll+jwt', jwk: publicJwk }, {
    iat: Math.floor(Date.now() / 1000), aud: [audience('dba')], lifetime_seconds: 3600,
    grants: [{ actions: ['dba:circles:read'], resources: [gate] }],
    device: { name: 'Local aggregate circle check', kind: 'server' },
  }, keys.privateKey);
  const started = await api('dba', '/api/v1/enrollments', { method: 'POST', auth: '', body: { request } });
  const issued = await api('dba', '/api/v1/enrollments/approve', { method: 'POST', body: { request: started.request } });
  const call = async (method, path, expected = 200) => {
    const url = `${sites.dba}${path}`;
    const send = async nonce => {
      const proof = await sdk.createProof({ privateKey: keys.privateKey, publicJwk, method, url, credential: issued.credential, nonce });
      const response = await fetch(url, { method, headers: { Authorization: `DBA ${issued.credential}`, DPoP: proof },
        redirect: 'error', signal: AbortSignal.timeout(15000) });
      return { response, value: await response.json() };
    };
    let result = await send();
    if (result.response.status === 401 && result.value.code === 'use_dpop_nonce') result = await send(result.value.dpop_nonce);
    assert.equal(result.response.status, expected, `Scoped circle policy ${method} failed (HTTP ${result.response.status})`);
    return result;
  };
  const read = async () => {
    const before = Date.now(), { response, value } = await call('GET', `/api/v1/circles/${gate}/policy`);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(value.version, 1); assert.equal(value.account, owner);
    assert(value.checked_at >= before - 1000 && value.checked_at <= Date.now() + 1000);
    assert.equal(value.gate.id, gate); assert.equal(value.gate.kind, 'circle');
    assert.equal(value.gate.state, 'active'); assert(Number.isSafeInteger(value.gate.policy_version));
    assert(value.cost_microdollars > 0);
    assert.equal(response.headers.get('X-DBA-Cost-Microdollars'), String(value.cost_microdollars));
    const serialized = JSON.stringify(value);
    for (const privateValue of [...helpers, 'Local acceptance circle', 'members', 'invitations', 'targets', 'token', 'join_url']) {
      assert(!serialized.includes(privateValue), 'Aggregate policy disclosed private roster data');
    }
    return value;
  };
  const first = await read();
  assert.equal(first.pending_change, null); assert.equal(first.pending_notice, null);
  assert.deepEqual({ n: first.gate.n, wait: first.gate.min_wait_s, members: first.gate.member_count,
    authority: first.gate.approval_authority_count, receiving: first.gate.receiving_approver_count, veto: first.gate.receiving_veto_count },
  { n: 2, wait: 30, members: 2, authority: 2, receiving: 2, veto: 2 });
  for (const [method, path] of [['GET', '/api/v1/circles/gate_notallowed/policy'], ['GET', `/api/v1/circles/${gate}`],
    ['GET', '/api/v1/circles'], ['GET', `/api/v1/circles/${gate}/change-quote`], ['GET', '/api/v1/credentials'],
    ['POST', `/api/v1/circles/${gate}/invitations`], ['POST', `/api/v1/circles/${gate}/changes`]]) await call(method, path, 403);
  console.log('ok exact-circle DBA read grant, aggregate server policy, private roster exclusion and denied dashboard/edit powers');
  const signal = new AbortController().signal;
  const adapter = createCirclePolicy({ controls: { run: (_feature, work) => work({ signal }) }, request: async (url, options) => {
    assert.equal(url, `${SERVICES.dba}/api/v1/circles/${gate}/policy`); assert.equal(options.method, 'GET');
    const { response, value } = await call('GET', `/api/v1/circles/${gate}/policy`);
    return Response.json(value, { status: response.status, headers: response.headers });
  } });
  read.check = () => adapter.check(gate, null, { signal });
  assert.equal((await read.check()).account, owner);
  return read;
}
