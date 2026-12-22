/** DBA prerequisite only: HashBin must still adopt saved bindings on every auth path. */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { localApi, until } from './phase2-api.mjs';
import { SERVICES, audience } from '../app/js/services.js';

export async function verifyServiceBinding(sites, dbaDir) {
  const api = localApi(sites), owner = 'phase2-binding-owner';
  const helpers = ['phase2-binding-pat', 'phase2-binding-sam'], auth = `LocalDev ${owner}`;
  const own = (path, options = {}) => api('dba', path, { auth, ...options });
  for (const account of [owner, ...helpers]) await api('dba', '/api/v1/dev/deposit', { method: 'POST', auth: `LocalDev ${account}`, body: { amount_microdollars: 1000000 } });
  const gate = (await own('/api/v1/gates', { method: 'POST', body: { kind: 'circle', label: 'Service attachment checkpoint', n: 2, min_wait_s: 15 } })).id;
  for (const account of helpers) {
    const invitation = await own(`/api/v1/circles/${gate}/invitations`, { method: 'POST', id: account, body: { account, label: account } });
    const token = decodeURIComponent(new URL(invitation.join_url).hash.slice('#circle-join/'.length));
    await api('dba', '/api/v1/circle-invitations/accept', { method: 'POST', auth: `LocalDev ${account}`, body: { token } });
  }
  await own(`/api/v1/gates/${gate}/activate`, { method: 'POST', body: {} });

  const sdk = await import(pathToFileURL(`${dbaDir}/packages/verify/src/index.js`).href);
  const service_circle = { binding: crypto.randomUUID(), gate, service_account: 'local-prerequisite-account', mode: 'bind' };
  const resource = `service-circle:${service_circle.binding}:${gate}:${service_circle.service_account}`;
  const pair = await sdk.generateKeyPair(false), publicJwk = await sdk.exportPublicJwk(pair.publicKey);
  const signed = await sdk.signJws({ typ: 'dba-enroll+jwt', jwk: publicJwk }, {
    iat: Math.floor(Date.now() / 1000), aud: [audience('hashbin')], device: { name: 'Service binding checkpoint', kind: 'server' },
    grants: [{ actions: ['hashbin:circle:manage'], resources: [resource] }, { actions: ['hashbin:content:delete'] }],
  }, pair.privateKey);
  const started = await api('dba', '/api/v1/enrollments', { method: 'POST', auth: '', body: { request: signed } });
  const { credential } = await own('/api/v1/enrollments/approve', { method: 'POST', body: { request: started.request } });
  const { secret } = await api('dba', '/api/v1/keys', { method: 'POST', auth: 'LocalDev operator', body: { name: 'Service attachment checkpoint', scopes: ['authorize'] } });
  const verifier = sdk.createVerifier({ audience: audience('hashbin'), issuer: sites.dba, online: { apiKey: secret } });
  const status = (binding = service_circle.binding, account = owner, expected = 200) => api('dba', '/api/v1/service-circles/status', {
    method: 'POST', auth: `ApiKey ${secret}`, body: { audience: audience('hashbin'), account, binding }, expected,
  });
  const decide = async (action, target, binding = service_circle) => {
    const url = `${SERVICES.hashbin}/api/content`;
    const proof = await sdk.createProof({ privateKey: pair.privateKey, publicJwk, method: 'POST', url, credential });
    return verifier.verifyOnline(new Request(url, { method: 'POST', headers: { Authorization: `DBA ${credential}`, DPoP: proof } }), { action, resource: target, service_circle: binding });
  };
  const quote = await api('dba', '/api/v1/service-circles/bind?dry_run=1', { method: 'POST', auth: `ApiKey ${secret}`, body: {} });
  assert(Number.isSafeInteger(quote.price_microdollars) && quote.price_microdollars > 0 && quote.price_microdollars <= 10000);
  await status(service_circle.binding, owner, 404);
  const bound = await decide('hashbin:circle:manage', resource);
  assert.equal(bound.allow, true); assert.equal(bound.expires_in, 0); assert.equal(bound.account, owner);
  assert.equal(bound.cost_microdollars, quote.price_microdollars);
  assert.deepEqual(bound.circle_binding, { id: service_circle.binding, gate, audience: audience('hashbin'), service_account: service_circle.service_account, state: 'active', created_at: bound.circle_binding.created_at, released_at: null });
  assert(!helpers.some(name => JSON.stringify(bound).includes(name)), 'Binding leaked a private circle roster');
  assert.deepEqual((await status()).binding, bound.circle_binding);
  await status(service_circle.binding, helpers[0], 404);
  const other = { ...service_circle, binding: crypto.randomUUID(), mode: 'enforce' };
  assert.equal((await decide('hashbin:content:delete', 'invented-operation', other)).code, 'circle_binding_unavailable');

  const enforced = { ...service_circle, mode: 'enforce' };
  const ask = () => decide('hashbin:content:delete', 'invented-operation', enforced);
  const pending = await ask(); assert.equal(pending.code, 'gate_pending');
  await own(`/api/v1/gate-requests/${pending.gate_request.id}/answer`, { method: 'POST', expected: 403, body: { gate, decision: 'allow' } });
  for (let i = 0; i < helpers.length; i++) {
    const helperAuth = `LocalDev ${helpers[i]}`;
    const inbox = await until(() => api('dba', '/api/v1/group-invites', { auth: helperAuth }), r => r.items.some(item => item.resource === 'invented-operation'), 'bound circle invitation');
    const item = inbox.items.find(item => item.resource === 'invented-operation');
    await api('dba', `/api/v1/group-invites/${item.id}/answer`, { method: 'POST', auth: helperAuth, body: { decision: 'allow' } });
    assert.equal((await ask()).allow, false, i ? 'Quorum skipped the minimum wait' : 'One helper replaced quorum');
  }
  const permit = await until(async () => {
    await new Promise(resolve => setTimeout(resolve, pending.gate_request.retry_after * 1000));
    return ask();
  }, r => r.allow === true, 'bound circle quorum and server wait', 40000);
  assert.equal(permit.expires_in, 0); assert.equal(permit.circle_binding.id, service_circle.binding);
  assert.equal((await ask()).allow, false, 'A consumed bound approval was reused');

  const changeQuote = await own(`/api/v1/circles/${gate}/change-quote`);
  const change = await own(`/api/v1/circles/${gate}/changes`, { method: 'POST', id: 'release-review', body: { version: changeQuote.version, max_cost_microdollars: changeQuote.price_microdollars, detach_service: service_circle.binding } });
  const waiting = await until(() => own(`/api/v1/circles/${gate}/changes/${change.id}`), r => r.status === 'waiting', 'release announcements');
  assert.equal(waiting.effective_at - waiting.announced_at, 86400000);
  for (const account of helpers) {
    const inbox = await api('dba', '/api/v1/circle-notices', { auth: `LocalDev ${account}` });
    assert(inbox.items.some(item => item.change === change.id && item.summary.detach_service?.service_account === service_circle.service_account), 'Release notice omitted the exact service account');
  }
  assert.equal((await status()).binding.state, 'active', 'Announcing detached a service early');
  await own(`/api/v1/circles/${gate}/changes/${change.id}`, { method: 'DELETE' });
  assert.equal((await status()).binding.state, 'active', 'Canceling detached a service');
  assert.deepEqual((await own(`/api/v1/circles/${gate}/services`)).bindings, [bound.circle_binding]);
  console.log('DBA service attachment prerequisite: exact consent, old ungated grant enforced, quorum/wait, one-use approval, account pin, announced release and cancellation passed. Real HashBin account enforcement is checked separately.');
}
