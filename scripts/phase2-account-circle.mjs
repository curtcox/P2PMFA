/** Real account binding: native/session/OAuth bypass refusal, quorum, wait and original release status. */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { localApi, linkLocal, until } from './phase2-api.mjs';
import { newPracticeIntent } from '../app/js/providers/hashbin-practice.js';
import { operationResource } from '../app/js/providers/hashbin-operation.js';
import { publicCircleSetup, accountCircleClient } from './phase2-account-circle-adapter.mjs';
import { audience } from '../app/js/services.js';

export async function prepareAccountCircle(sites, dbaDir) {
  const api = localApi(sites), owner = 'phase2-account-circle', helpers = ['phase2-bound-pat', 'phase2-bound-sam'];
  const auth = `LocalDev ${owner}`, own = (site, path, options = {}) => api(site, path, { auth, ...options });
  for (const account of [owner, ...helpers]) await api('dba', '/api/v1/dev/deposit', { method: 'POST', auth: `LocalDev ${account}`, body: { amount_microdollars: 3000000 } });
  await linkLocal(api, sites, 'hashbin', '/api/auth/dba/link', auth, auth);
  // HashBin charges the linked DBA account through tally, so fund it after linking.
  await own('hashbin', '/api/balance/dev-deposit', { method: 'POST', body: { amount_cents: 1000 } });
  const gate = (await own('dba', '/api/v1/gates', { method: 'POST', body: { kind: 'circle', label: 'Account-wide publishing checkpoint', n: 2, min_wait_s: 15 } })).id;
  for (const account of helpers) {
    const invite = await own('dba', `/api/v1/circles/${gate}/invitations`, { method: 'POST', id: account, body: { account, label: account } });
    const token = decodeURIComponent(new URL(invite.join_url).hash.slice('#circle-join/'.length));
    await api('dba', '/api/v1/circle-invitations/accept', { method: 'POST', auth: `LocalDev ${account}`, body: { token } });
  }
  await own('dba', `/api/v1/gates/${gate}/activate`, { method: 'POST', body: {} });
  const sdk = await import(pathToFileURL(`${dbaDir}/packages/verify/src/index.js`).href);
  const enroll = async (grants, audiences = [audience('hashbin')]) => {
    const pair = await sdk.generateKeyPair(false), publicJwk = await sdk.exportPublicJwk(pair.publicKey);
    const request = await sdk.signJws({ typ: 'dba-enroll+jwt', jwk: publicJwk }, {
      iat: Math.floor(Date.now() / 1000), aud: audiences, grants, device: { name: 'Account binding checkpoint', kind: 'server' },
    }, pair.privateKey);
    const started = await api('dba', '/api/v1/enrollments', { method: 'POST', auth: '', body: { request } });
    const { credential } = await own('dba', '/api/v1/enrollments/approve', { method: 'POST', body: { request: started.request } });
    return { privateKey: pair.privateKey, publicJwk, credential };
  };
  const send = async (deviceOrAuth, path, { method = 'POST', body, type = 'text/plain', accept } = {}) => {
    const url = `${sites.hashbin}${path}`, headers = { 'Content-Type': type, ...(accept ? { Accept: accept } : {}) };
    if (typeof deviceOrAuth === 'string') headers.Authorization = deviceOrAuth;
    else { headers.Authorization = `DBA ${deviceOrAuth.credential}`; headers.DPoP = await sdk.createProof({ ...deviceOrAuth, method, url }); }
    const response = await fetch(url, { method, headers, ...(body === undefined ? {} : { body }), redirect: 'error', signal: AbortSignal.timeout(15000) });
    const value = await response.json();
    return { status: response.status, value };
  };
  const jsonSend = (deviceOrAuth, path, body) => send(deviceOrAuth, path, { body: JSON.stringify(body), type: 'application/json' });
  const snapshot = async () => ({ balance: (await own('hashbin', '/api/balance')).balance_cents,
    count: (await own('hashbin', '/api/user/uploads')).total_count });
  const intent = { ...await newPracticeIntent(gate, 'local-account-binding'), operationVersion: 1 };
  const resource = operationResource(intent), path = `${resource}&expected_account=${owner}`;
  // These credentials predate binding. No app reconfiguration is needed to revoke their bypass.
  const writer = await enroll([{ actions: ['hashbin:content:write'], resources: [resource] }, { actions: ['hashbin:uploads:read'], resources: [resource] }]);
  const extensionSubject = `retention:${intent.cid}:1:1`;
  const extender = await enroll([{ actions: ['hashbin:content:extend'], resources: [extensionSubject] }]);
  const session = await enroll([{ actions: ['hashbin:session'] }]);
  const key = await own('hashbin', '/api/auth/apikeys', { method: 'POST', expected: 201, body: { name: 'Pre-binding key', scopes: ['content:write', 'content:extend'] } });
  const redirect = 'https://example.invalid/callback';
  const app = await own('hashbin', '/api/developers/apps', { method: 'POST', expected: 201, body: { app_name: 'Local bypass checkpoint', redirect_uris: [redirect] } });
  const verifier = crypto.randomUUID() + crypto.randomUUID();
  const challenge = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))).toString('base64url');
  const authorized = await send(auth, '/oauth/authorize', { body: JSON.stringify({ client_id: app.client_id, redirect_uri: redirect,
    response_type: 'code', scope: 'content:write content:extend', state: 'local-checkpoint', code_challenge: challenge, code_challenge_method: 'S256', spending_limit: 1 }), type: 'application/json', accept: 'application/json' });
  assert.equal(authorized.status, 200);
  const code = new URL(authorized.value.redirect_to).searchParams.get('code');
  const token = await jsonSend('', '/oauth/token', { grant_type: 'authorization_code', client_id: app.client_id, code, redirect_uri: redirect, code_verifier: verifier });
  assert.equal(token.status, 200); assert(token.value.access_token);

  // Return the check so the runner can issue these old grants before the separate
  // audience-wide gate policy is enabled, without warming HashBin's writing catalog.
  return async () => {
    const prepared = await own('hashbin', '/api/account/circle/prepare', { method: 'POST', body: { gate } });
    const { draft } = prepared; assert.equal(draft.service_account, owner); assert.equal(draft.account, owner);
    const manage = await enroll([{ actions: ['hashbin:circle:manage'], resources: [prepared.resource], limits: { uses: { count: 1, per: 'total' } } }]);
    const consent = { binding: draft.id, expected_account: owner, consent: true, max_cost_microdollars: draft.price_microdollars };
    const refused = await jsonSend(manage, '/api/account/circle/activate', { ...consent, consent: false });
    assert.equal(refused.status, 409);
    assert.equal((await own('hashbin', '/api/account/circle')).binding, null);
    const setup = publicCircleSetup(draft), connect = (mode, options = {}) => accountCircleClient({ sites, sdk, enroll, setup, mode, ...options });
    const activation = await connect('setup', { loseActivation: true });
    const imported = await activation.call('saved'); assert.equal(imported.view.binding, null);
    const policy = await activation.policy(); assert.equal(policy.account, owner);
    await activation.policy(policy);
    let claims = 0;
    await assert.rejects(activation.call('activate', { beforeDispatch: async () => { claims++; } }), /Invented lost activation success/);
    assert.equal(claims, 1); assert.equal(activation.lost, true);
    const reader = await connect('review');
    let recovered = (await reader.call('saved')).view;
    assert.equal(recovered.binding.state, 'active');
    assert.equal(activation.sent.filter(r => r.method === 'POST').length, 1);
    assert(reader.sent.every(r => r.method === 'GET'));
    // Read-only recovery must not have activation or update authority.
    assert.equal((await jsonSend(reader.device, '/api/account/circle/activate', consent)).status, 403);
    assert.equal((await jsonSend(reader.device, `/api/account/circle/${draft.id}/check?expected_account=${owner}`, { binding: draft.id, expected_account: owner })).status, 403);
    const initial = await snapshot();
    for (const credential of [auth, `ApiKey ${key.api_key}`, `Bearer ${token.value.access_token}`, session]) {
      for (const target of ['/api/content', `/api/content/${intent.cid}/upload`, path, '/api/publish']) {
        const result = await send(credential, target, { body: intent.body });
        assert.equal(result.status, 403, `Account barrier allowed ${target} (${result.value.code || result.value.error})`);
      }
    }
    await own('hashbin', '/api/auth/dba/link', { method: 'DELETE', body: {}, expected: 409 });
    assert.deepEqual(await snapshot(), initial);
    assert.equal((await own('hashbin', `/api/content/${intent.cid}`, { expected: 404 })).error, 'Content not found');

    const upload = () => send(writer, path, { body: intent.body });
    const pending = await upload(); assert.equal(pending.status, 403); assert.equal(pending.value.code, 'gate_pending');
    await own('dba', `/api/v1/gate-requests/${pending.value.gate_request.id}/answer`, { method: 'POST', body: { gate, decision: 'allow' }, expected: 403 });
    let notBefore = 0;
    for (const account of helpers) {
      const inbox = await until(() => api('dba', '/api/v1/group-invites', { auth: `LocalDev ${account}` }), r => r.items.some(item => item.resource === resource), 'account-bound publishing approval');
      const item = inbox.items.find(item => item.resource === resource); notBefore = Math.max(notBefore, item.not_before);
      await api('dba', `/api/v1/group-invites/${item.id}/answer`, { method: 'POST', auth: `LocalDev ${account}`, body: { decision: 'allow' } });
      const early = await upload(); assert.equal(early.status, 403); assert.equal(early.value.code, 'gate_pending');
      assert.deepEqual(await snapshot(), initial);
    }
    const stored = await until(async () => {
      await new Promise(resolve => setTimeout(resolve, pending.value.gate_request.retry_after * 1000));
      const result = await upload();
      if (result.status === 403 && result.value.code === 'gate_pending') return null;
      assert.equal(result.status, 201, `Bound publishing failed (${result.value.code || result.value.error})`); return result;
    }, Boolean, 'account-bound publishing quorum and wait', 40000);
    assert(Date.now() >= notBefore);
    const after = await snapshot(); assert.equal(initial.balance - after.balance, stored.value.cost_cents); assert.equal(after.count, initial.count + 1);
    const read = await send(writer, path, { method: 'GET' });
    assert.equal(read.status, 200); assert.equal(read.value.operation.state, 'stored');
    assert.deepEqual(await snapshot(), after, 'Read-only recovery changed publishing balance');
    const again = await upload(); assert.equal(again.status, 403); assert.equal(again.value.code, 'gate_pending');
    assert.notEqual(again.value.gate_request.id, pending.value.gate_request.id);
    assert.deepEqual(await snapshot(), after, 'A completed quorum was reused for another paid effect');

    for (const credential of [auth, `ApiKey ${key.api_key}`, `Bearer ${token.value.access_token}`, session]) {
      const result = await jsonSend(credential, `/api/content/${intent.cid}/extend`, { additional_months: 1, max_cost_cents: 1 });
      assert.equal(result.status, 403, 'An alternate credential extended a protected file');
    }
    const extend = () => jsonSend(extender, `/api/content/${intent.cid}/extend`, { additional_months: 1, max_cost_cents: 1 });
    const extensionPending = await extend(); assert.equal(extensionPending.status, 403); assert.equal(extensionPending.value.code, 'gate_pending');
    const beforeExtension = await own('hashbin', `/api/content/${intent.cid}`);
    for (const account of helpers) {
      const inbox = await until(() => api('dba', '/api/v1/group-invites', { auth: `LocalDev ${account}` }),
        r => r.items.some(item => item.resource === extensionSubject), 'account-bound retention approval');
      const item = inbox.items.find(item => item.resource === extensionSubject);
      await api('dba', `/api/v1/group-invites/${item.id}/answer`, { method: 'POST', auth: `LocalDev ${account}`, body: { decision: 'allow' } });
      const early = await extend(); assert.equal(early.status, 403); assert.equal(early.value.code, 'gate_pending');
      assert.deepEqual(await snapshot(), after);
    }
    const extended = await until(async () => {
      await new Promise(resolve => setTimeout(resolve, extensionPending.value.gate_request.retry_after * 1000));
      const result = await extend();
      if (result.status === 403 && result.value.code === 'gate_pending') return null;
      assert.equal(result.status, 200, `Bound retention failed (${result.value.code || result.value.error})`); return result;
    }, Boolean, 'account-bound retention quorum and wait', 40000);
    const afterExtension = await snapshot();
    assert.equal(after.balance - afterExtension.balance, extended.value.cost_cents);
    assert.equal(afterExtension.count, after.count);
    assert(Date.parse(extended.value.expires_at) > Date.parse(beforeExtension.expires_at));
    const quote = await own('dba', `/api/v1/circles/${gate}/change-quote`);
    const change = await own('dba', `/api/v1/circles/${gate}/changes`, { method: 'POST', id: 'account-release', body: { version: quote.version,
      max_cost_microdollars: quote.price_microdollars, detach_service: draft.id } });
    const waiting = await until(() => own('dba', `/api/v1/circles/${gate}/changes/${change.id}`), r => r.status === 'waiting', 'account binding release notices');
    assert.equal(waiting.effective_at - waiting.announced_at, 86400000);
    const releaseReview = await reader.call('review', { previous: recovered.binding });
    assert.equal(releaseReview.provider.binding.state, 'active'); assert.equal(releaseReview.view.binding.state, 'active');
    assert.equal(releaseReview.provider.release.id, change.id);
    assert.equal(releaseReview.provider.release.effective_at, waiting.effective_at);
    assert.equal(releaseReview.view.binding.checked_at, recovered.binding.checked_at, 'Read-only review changed HashBin enforcement');
    for (const account of helpers) {
      const notices = await api('dba', '/api/v1/circle-notices', { auth: `LocalDev ${account}` });
      assert(notices.items.some(item => item.change === change.id && item.summary.detach_service.service_account === owner));
    }
    assert.equal((await own('hashbin', '/api/account/circle/check', { method: 'POST', body: {} })).binding.state, 'active');
    assert.equal((await send(auth, path, { body: intent.body })).status, 403, 'Announcing release disabled the barrier early');
    await own('dba', `/api/v1/circles/${gate}/changes/${change.id}`, { method: 'DELETE' });
    const canceled = await reader.call('review', { previous: recovered.binding });
    assert.equal(canceled.provider.release, null); assert.equal(canceled.provider.binding.state, 'active');
    const updater = await connect('check');
    recovered = (await updater.call('check', { previous: recovered.binding })).view;
    assert.equal(recovered.binding.state, 'active');
    assert.equal((await reader.call('saved', { previous: recovered.binding })).view.binding.checked_at, recovered.binding.checked_at);
    assert.equal(updater.sent.filter(r => r.method === 'POST').length, 1);
    assert.deepEqual(await snapshot(), afterExtension);
    console.log('ok real HashBin account circle: exact consent, status recovery, native key/OAuth/session bypass refusal, old ungated writing/retention grants held for quorum/wait, exact operation receipt, fresh approval, unlink refusal and announced full-day release/cancellation');
    console.log('ok real account-circle app adapter: exact setup and policy, one lost activation success, read-only original-account recovery and release/cancellation review, refused management/update powers and separate one-use status update');
  };
}
