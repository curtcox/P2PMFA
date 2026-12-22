/** Exercise real HashBin side effects through its existing online DBA verifier. */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { localApi, linkLocal, until } from './phase2-api.mjs';
import { verifyPracticeAdapter } from './phase2-practice.mjs';
import { audience as serviceHost } from '../app/js/services.js';

export async function verifyProtectedService(sites, dbaDir) {
  const api = localApi(sites);
  const owner = 'phase2-service-owner', helpers = ['phase2-service-bob', 'phase2-service-carol'];
  const auth = `LocalDev ${owner}`;
  const asOwner = (site, path, options = {}) => api(site, path, { auth, ...options });
  for (const account of [owner, ...helpers]) await api('dba', '/api/v1/dev/deposit', { method: 'POST', auth: `LocalDev ${account}`, body: { amount_microdollars: 5000000 } });
  await linkLocal(api, sites, 'hashbin', '/api/auth/dba/link', auth, auth);
  // HashBin charges the linked DBA account through tally, so fund it after linking.
  await asOwner('hashbin', '/api/balance/dev-deposit', { method: 'POST', body: { amount_cents: 1000 } });
  const gate = (await asOwner('dba', '/api/v1/gates', { method: 'POST', body: { kind: 'circle', label: 'Publishing approval', n: 2, min_wait_s: 15 } })).id;
  for (const account of helpers) {
    const invitation = await asOwner('dba', `/api/v1/circles/${gate}/invitations`, { method: 'POST', id: account, body: { account, label: account } });
    const url = new URL(invitation.join_url); assert.equal(url.origin, sites.dba);
    const token = decodeURIComponent(url.hash.slice('#circle-join/'.length));
    await api('dba', '/api/v1/circle-invitations/accept', { method: 'POST', auth: `LocalDev ${account}`, body: { token } });
  }
  await asOwner('dba', `/api/v1/gates/${gate}/activate`, { method: 'POST', body: {} });

  const { generateKeyPair, exportPublicJwk, signJws, createProof } = await import(pathToFileURL(`${dbaDir}/packages/verify/src/index.js`).href);
  const action = 'hashbin:content:write';
  const enroll = async (require, limits, resources, additional = []) => {
    const pair = await generateKeyPair(false), publicJwk = await exportPublicJwk(pair.publicKey);
    const request = await signJws({ typ: 'dba-enroll+jwt', jwk: publicJwk }, {
      iat: Math.floor(Date.now() / 1000), aud: additional.some(g => g.actions.some(a => a.startsWith('dba:'))) ? [serviceHost('hashbin'), serviceHost('dba')] : [serviceHost('hashbin')],
      grants: [{ actions: [action], ...(require ? { require } : {}), ...(limits ? { limits } : {}), ...(resources ? { resources } : {}) }, ...additional],
      device: { name: 'Local protected publisher', kind: 'server' },
    }, pair.privateKey);
    const started = await api('dba', '/api/v1/enrollments', { method: 'POST', auth: '', body: { request } });
    const issued = await asOwner('dba', '/api/v1/enrollments/approve', { method: 'POST', body: { request: started.request } });
    return { privateKey: pair.privateKey, publicJwk, credential: issued.credential };
  };
  // Issue the alternatives before the audience policy changes, to cover older grants too.
  const gated = await enroll({ gates: [{ any: [gate], timeout_s: 120 }] });
  const ungated = await enroll();
  const ownerAlternative = await enroll({ gates: [{ any: [gate, 'owner'], timeout_s: 120 }] });
  const audience = await api('dba', `/api/v1/audiences/${serviceHost('hashbin')}`);
  assert(audience.catalog.some(entry => entry.action === action));
  await api('dba', `/api/v1/audiences/${serviceHost('hashbin')}`, { method: 'PATCH', auth: 'LocalDev operator', body: {
    catalog: audience.catalog.map(entry => entry.action === action ? { ...entry, gates: { require: true, kinds: ['circle'], fail_open: false } } : entry),
  } });

  const text = `Invented Phase 2 service acceptance ${crypto.randomUUID()}. ${'No private notes or real payments. '.repeat(8)}`;
  const upload = async (device, body = text) => {
    const url = `${sites.hashbin}/api/content`;
    const proof = await createProof({ ...device, method: 'POST', url });
    const response = await fetch(url, { method: 'POST', headers: { Authorization: `DBA ${device.credential}`, DPoP: proof, 'Content-Type': 'text/plain' }, body, redirect: 'error', signal: AbortSignal.timeout(15000) });
    const value = await response.json();
    // Only the status and public error code are included if a check fails below.
    return { status: response.status, value };
  };
  const snapshot = async () => ({
    balance: (await asOwner('hashbin', '/api/balance')).balance_cents,
    count: (await asOwner('hashbin', '/api/user/uploads')).total_count,
  });
  const initial = await snapshot(); assert.equal(initial.count, 0);
  for (const device of [ungated, ownerAlternative]) {
    const denied = await upload(device);
    assert.equal(denied.status, 403);
    assert(denied.value.reasons?.includes('gate_required'), `Alternative grant was not refused by circle policy (${denied.value.code || denied.value.error})`);
  }
  assert.deepEqual(await snapshot(), initial, 'Refused credentials changed content or charged the publishing account');

  const pending = await upload(gated); assert.equal(pending.status, 403);
  assert.equal(pending.value.code, 'gate_pending');
  const requestId = pending.value.gate_request.id;
  const retry = await upload(gated); assert.equal(retry.value.gate_request.id, requestId, 'A lost reply must reuse its outstanding approval');
  await asOwner('dba', `/api/v1/gate-requests/${requestId}/answer`, { method: 'POST', body: { gate, decision: 'allow' }, expected: 403 });
  const invitations = [];
  for (const account of helpers) {
    const inbox = await until(() => api('dba', '/api/v1/group-invites', { auth: `LocalDev ${account}` }), value => value.items.length > 0, 'protected upload approval');
    const invitation = inbox.items[0]; invitations.push(invitation);
    await api('dba', `/api/v1/group-invites/${invitation.id}/answer`, { method: 'POST', auth: `LocalDev ${account}`, body: { decision: 'allow' } });
    const early = await upload(gated);
    assert.equal(early.status, 403); assert.equal(early.value.code, 'gate_pending');
    assert.deepEqual(await snapshot(), initial, 'A pending approval uploaded content or charged the publishing account');
  }
  assert.equal(invitations[0].not_before, invitations[1].not_before);
  const published = await until(() => upload(gated), result => {
    if (result.status === 403 && result.value.code === 'gate_pending') return false;
    assert.equal(result.status, 201, `Protected upload failed (${result.value.code || result.value.error})`);
    return true;
  }, 'actual HashBin upload after server wait', 30000);
  assert(Date.now() >= invitations[0].not_before);
  assert(published.value.cid); assert(published.value.cost_cents > 0);
  const after = await snapshot();
  assert.equal(after.count, 1); assert.equal(initial.balance - after.balance, published.value.cost_cents);
  const stored = await asOwner('hashbin', `/api/content/${published.value.cid}`);
  assert.equal(stored.size_bytes, new TextEncoder().encode(text).length);
  const download = new URL(published.value.url); assert.equal(download.origin, sites.hashbin);
  const bytes = await fetch(download, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  assert.equal(bytes.status, 200); assert.equal(await bytes.text(), text);

  // A successful operation consumes its quorum; retrying cannot repeat a paid side effect.
  const next = await upload(gated); assert.equal(next.status, 403); assert.equal(next.value.code, 'gate_pending');
  assert.notEqual(next.value.gate_request.id, requestId);
  assert.deepEqual(await snapshot(), after, 'Reusing the completed approval charged or extended the upload again');
  const vetoInbox = await until(() => api('dba', '/api/v1/group-invites', { auth: `LocalDev ${helpers[0]}` }), value => value.items.some(item => item.id !== invitations[0].id), 'new upload approval');
  await api('dba', `/api/v1/group-invites/${vetoInbox.items.find(item => item.id !== invitations[0].id).id}/answer`, { method: 'POST', auth: `LocalDev ${helpers[0]}`, body: { decision: 'deny' } });
  const vetoed = await upload(gated); assert.equal(vetoed.status, 403); assert.equal(vetoed.value.code, 'gate_denied');
  assert.deepEqual(await snapshot(), after, 'A vetoed upload changed content or the publishing balance');
  for (const loseReply of [false, true]) await verifyPracticeAdapter({ api, sites, helpers, gate, enroll, snapshot, createProof, loseReply, ownerAuth: auth });
  await verifyPracticeAdapter({ api, sites, helpers, gate, enroll, snapshot, createProof, ownerAuth: auth, purpose: 'evidence' });
  console.log('ok actual HashBin upload held through quorum and server wait, old/owner-alternative grants refused, one paid effect, fresh-request veto');
}
