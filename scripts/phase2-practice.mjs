/** Exercise the app adapter against actual HashBin and DBA, with an invented lost final reply. */
import assert from 'node:assert/strict';
import { newPracticeIntent } from '../app/js/providers/hashbin-practice.js';
import { createHashbinOperation, operationApproval, operationResource, operationUrl } from '../app/js/providers/hashbin-operation.js';
import { until } from './phase2-api.mjs';
import { circlePolicyGrant, createCirclePolicy } from '../app/js/providers/circle-policy.js';
import { sealEvidence, openEvidence } from '../app/js/evidence.js';
import { newEvidencePublication } from '../app/js/evidence-publication.js';
import { SERVICES, audience } from '../app/js/services.js';

export async function verifyPracticeAdapter({ api, sites, helpers, gate, enroll, snapshot, createProof, loseReply = true, ownerAuth, purpose = 'practice' }) {
  const notes = `Invented encrypted response notes ${crypto.randomUUID()}: called the bank.`, files = await sealEvidence(notes);
  const makeIntent = async () => purpose === 'evidence' ? newEvidencePublication(files.bundle, files.keyFile, gate, 'local-checkpoint') : newPracticeIntent(gate, 'local-checkpoint');
  const intent = { ...await makeIntent(), operationVersion: 1 };
  const { audience: _audience, ...policyGrant } = circlePolicyGrant(gate);
  const [grant, readGrant] = operationApproval(intent), device = await enroll(grant.require, grant.limits, grant.resources, [readGrant, policyGrant]);
  const initial = await snapshot(), signal = new AbortController().signal;
  const substitute = { ...await makeIntent(), operationVersion: 1 };
  for (const path of ['/api/content?retention_months=1&max_cost_cents=1', operationResource(substitute)]) {
    const url = `${sites.hashbin}${path}`;
    const denied = await fetch(url, { method: 'POST', body: intent.body, signal,
      headers: { Authorization: `DBA ${device.credential}`, DPoP: await createProof({ ...device, method: 'POST', url }), 'Content-Type': 'text/plain' } });
    assert.equal(denied.status, 403, 'A CID-only device must not write another CID or use the legacy endpoint');
    await denied.body.cancel(); assert.deepEqual(await snapshot(), initial);
  }
  const priorInvites = new Map();
  for (const account of helpers) priorInvites.set(account, new Set((await api('dba', '/api/v1/group-invites', { auth: `LocalDev ${account}` })).items.map(item => item.id)));
  let authorized = false, pendingId = null, finalLost = false, polls = 0;
  const request = async (url, options) => {
    const u = new URL(url);
    if (u.origin === SERVICES.dba) {
      assert.equal(u.pathname, `/api/v1/circles/${gate}/policy`); assert.equal(options.method, 'GET');
      const localUrl = `${sites.dba}${u.pathname}`;
      const send = async nonce => fetch(localUrl, { ...options, headers: { ...options.headers, Authorization: `DBA ${device.credential}`,
        DPoP: await createProof({ ...device, method: 'GET', url: localUrl, nonce }) } });
      let response = await send();
      if (response.status === 401) {
        const value = await response.clone().json();
        if (value.code === 'use_dpop_nonce') { await response.body.cancel(); response = await send(value.dpop_nonce); }
      }
      return new Response(response.body, { status: response.status, headers: response.headers });
    }
    assert.equal(u.origin, SERVICES.hashbin);
    if (options.method === 'POST') {
      assert.equal(options.body, intent.body);
      if (purpose === 'evidence') {
        assert(!options.body.includes(notes)); assert(!options.body.includes(JSON.parse(files.keyFile).key));
      }
    }
    assert(!new Headers(options.headers).has('Authorization'));
    const localUrl = `${sites.hashbin}${u.pathname}${u.search}`;
    const once = async () => {
      if (options.method === 'POST') polls++;
      const proof = await createProof({ ...device, method: options.method, url: localUrl });
      return fetch(localUrl, { ...options, headers: { ...options.headers, Authorization: `DBA ${device.credential}`, DPoP: proof } });
    };
    if (options.method === 'GET') { const read = await once(); return new Response(read.body, { status: read.status, headers: read.headers }); }
    let response = await once();
    if (response.status !== 403) {
      const failure = await response.clone().json().catch(() => ({}));
      const codes = [failure.error, failure.code, failure.dba_code, failure.details?.dba_code].filter(x => typeof x === 'string' && /^[A-Za-z_]{1,80}$/.test(x)).join('/');
      throw new Error(`Practice initial authorization: HTTP ${response.status} (${codes})`);
    }
    const pending = await response.json(); assert.equal(pending.code, 'gate_pending'); pendingId = pending.gate_request.id;
    let retryAfter = pending.gate_request.retry_after;
    assert.deepEqual(await snapshot(), initial);
    for (const account of helpers) {
      const inbox = await until(() => api('dba', '/api/v1/group-invites', { auth: `LocalDev ${account}` }),
        value => value.items.some(item => !priorInvites.get(account).has(item.id)), 'app practice circle invitation');
      const invitation = inbox.items.find(item => !priorInvites.get(account).has(item.id));
      assert.equal(invitation.n, 2); assert.equal(invitation.audience, audience('hashbin')); assert.equal(invitation.action, 'hashbin:content:write');
      assert.equal(invitation.resource, operationResource(intent), 'Circle approvers must see the exact content address');
      await api('dba', `/api/v1/group-invites/${invitation.id}/answer`, { method: 'POST', auth: `LocalDev ${account}`, body: { decision: 'allow' } });
      response = await once(); assert.equal(response.status, 403);
      const waiting = await response.json(); assert.equal(waiting.code, 'gate_pending'); retryAfter = waiting.gate_request.retry_after;
      assert.deepEqual(await snapshot(), initial, 'App adapter caused a paid effect before server wait');
    }
    // This shim plays only the frame's documented gate-pending retry. The actual services
    // decide every attempt; no app timer or signed identity answer can authorize one.
    response = await until(async () => {
      assert(Number.isSafeInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 30, 'The service must give a bounded gate retry interval');
      await new Promise(resolve => setTimeout(resolve, retryAfter * 1000));
      const r = await once();
      if (r.status === 403) { const denied = await r.clone().json(); if (denied.code === 'gate_pending') { assert.equal(denied.gate_request.id, pendingId); retryAfter = denied.gate_request.retry_after; await r.body.cancel(); return null; } }
      return r;
    }, value => value !== null, 'app adapter upload after server wait', 30000);
    if (response.status !== 201) {
      const failure = await response.clone().json().catch(() => ({}));
      const codes = [failure.error, failure.code, failure.dba_code, failure.details?.dba_code, ...(failure.reasons || [])]
        .filter(value => typeof value === 'string' && /^[A-Za-z_]{1,80}$/.test(value)).join('/');
      throw new Error(`${purpose} final publishing authorization: HTTP ${response.status} (${codes})`);
    }
    authorized = true;
    if (!loseReply) return new Response(response.body, { status: response.status, headers: response.headers });
    await response.body.cancel(); finalLost = true;
    throw new Error('Invented lost successful app publish reply');
  };
  let limited = false;
  const publicTransport = async (url, options) => {
    const u = new URL(url); assert([SERVICES.hashbin, SERVICES.content].includes(u.origin));
    assert.equal(options.method, 'GET'); assert(!options.headers);
    const response = await fetch(`${sites.hashbin}${u.pathname}${u.search}`, options);
    if (purpose === 'evidence' && u.origin === SERVICES.content && response.status === 200) assert.equal(await openEvidence(await response.clone().text(), files.keyFile), notes);
    if (u.origin === SERVICES.content && response.status === 429) limited = true;
    return new Response(response.body, { status: response.status, headers: response.headers });
  };
  const feature = purpose === 'evidence' ? 'evidence-publish' : 'practice-publish';
  const controls = { run: (requested, work) => { assert.equal(requested, feature); return work({ signal }); } };
  const adapter = createHashbinOperation({ request, publicTransport, controls, purpose });
  const circle = createCirclePolicy({ request, controls, feature });
  const checked = await circle.check(gate, null, { signal });
  assert.equal(checked.account, ownerAuth.slice('LocalDev '.length));
  const identified = await adapter.inspect(intent, { signal });
  assert.equal(identified.operation, null); intent.accountId = identified.accountId;
  let checks = 0;
  const beforeDispatch = async signal => { await circle.check(gate, checked, { signal }); checks++; };
  if (loseReply) await assert.rejects(adapter.publish(intent, { signal, beforeDispatch }), /Invented lost successful/);
  else { const result = await adapter.publish(intent, { signal, beforeDispatch }); assert.equal(result.outcome, 'stored'); assert.equal(result.costCents, 1); assert.equal(result.operationReceipt.operation.id, intent.id); }
  assert.equal(checks, 1, 'A fresh app circle check must run immediately before the upload');
  assert(authorized && finalLost === loseReply && polls > 3);
  const after = await snapshot(); assert.equal(after.count, initial.count + 1); assert.equal(initial.balance - after.balance, 1);
  const beforeRead = polls;
  if (loseReply) assert.equal((await adapter.reconcile(intent, { signal })).outcome, 'stored');
  assert.equal(polls, beforeRead); assert.deepEqual(await snapshot(), after);
  // The default service allowance permits one public download. Further readback must
  // stay unconfirmed; do not buy bandwidth, reuse a cached body or publish again.
  await assert.rejects(adapter.reconcile(intent, { signal }), /readback was not confirmed/);
  assert(limited, 'The second public download must encounter the actual content rate limit');
  assert.equal(polls, beforeRead); assert.deepEqual(await snapshot(), after);
  // A one-use device cannot spend again even with a fresh proof; the old quorum is not reused.
  const bound = new URL(operationUrl(intent)), localUrl = `${sites.hashbin}${bound.pathname}${bound.search}`;
  const response = await fetch(localUrl, { method: 'POST', body: intent.body, signal,
    headers: { Authorization: `DBA ${device.credential}`, DPoP: await createProof({ ...device, method: 'POST', url: localUrl }), 'Content-Type': 'text/plain' } });
  assert.equal(response.status, 403); await response.body.cancel(); assert.deepEqual(await snapshot(), after);
  const repeated = await fetch(localUrl, { method: 'POST', body: intent.body, signal, headers: { Authorization: ownerAuth, 'Content-Type': 'text/plain' } });
  assert.equal(repeated.status, 409); await repeated.body.cancel(); assert.deepEqual(await snapshot(), after, 'Even a session replay of this operation must not charge or extend again');
  console.log(`ok app HashBin ${purpose} adapter: ${loseReply ? 'lost-success read-only recovery' : 'matching upload receipt and independent bytes'}, exact operation permission/receipt, account pin, single-dispatch session replay guard and exact circle resource, actual quorum and server wait, one-cent/one-use grant, subsequent rate limit unconfirmed and no repeat charge`);
}
