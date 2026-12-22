/** Real local API integration; this is not the app's consent flow or a live alert claim. */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { CRONLY_POLL_MS, localApi, linkLocal, until } from './phase2-api.mjs';
import { prepareEncryptedReminder } from './phase2-alert.mjs';
import { verifyDeviceAlerts } from './phase2-device.mjs';
import { verifyCronlyAdapter, verifySubethaAdapter } from './phase2-adapters.mjs';
import { verifyReminderSetup } from './phase2-reminders.mjs';
import { verifyCirclePolicy } from './phase2-circle-policy.mjs';
import { SERVICES, audience } from '../app/js/services.js';

export async function verifyPhase2(sites, dbaDir, { browserCheck = null } = {}) {
  const api = localApi(sites);
  const owner = 'phase2-owner', helpers = ['phase2-bob', 'phase2-carol'];
  for (const account of [owner, ...helpers, 'operator']) await api('dba', '/api/v1/dev/deposit', { method: 'POST', auth: `LocalDev ${account}`, body: { amount_microdollars: 5000000 } });
  const bootstrap = handle => api('subetha', '/v1/dev/bootstrap', { method: 'POST', auth: '', body: { secret: 'phase2-local-only', handle, credit_usd: 5 }, expected: 201 });
  const publisher = await bootstrap('phase2owner'), reader = await bootstrap('phase2bob');
  const pubAuth = `Bearer ${publisher.token}`, readAuth = `Bearer ${reader.token}`;
  // Cronly charges for linking itself, so its unlinked account needs credit first.
  await api('cronly', '/api/dev/deposit', { method: 'POST', body: { amount_microdollars: 5000000 } });
  await linkLocal(api, sites, 'cronly', '/api/dba/link');
  await linkLocal(api, sites, 'hashbin', '/api/auth/dba/link');
  // Both charge the linked DBA account through tally, so fund it after linking.
  await api('cronly', '/api/dev/deposit', { method: 'POST', body: { amount_microdollars: 5000000 } });
  await api('hashbin', '/api/balance/dev-deposit', { method: 'POST', body: { amount_cents: 1000 } });
  await linkLocal(api, sites, 'subetha', '/v1/dba/link', pubAuth);
  await linkLocal(api, sites, 'subetha', '/v1/dba/link', readAuth, 'LocalDev phase2-bob');

  const gate = (await api('dba', '/api/v1/gates', { method: 'POST', body: { kind: 'circle', label: 'Local acceptance circle', n: 2, min_wait_s: 30 } })).id;
  for (const account of helpers) {
    const invitation = await api('dba', `/api/v1/circles/${gate}/invitations`, { method: 'POST', id: account, body: { account, label: account } });
    const join = new URL(invitation.join_url); assert.equal(join.origin, sites.dba);
    const token = decodeURIComponent(join.hash.slice('#circle-join/'.length));
    // The other helper cannot steal this invitation.
    await api('dba', '/api/v1/circle-invitations/accept', { method: 'POST', auth: `LocalDev ${account === helpers[0] ? helpers[1] : helpers[0]}`, body: { token }, expected: 403 });
    await api('dba', '/api/v1/circle-invitations/accept', { method: 'POST', auth: `LocalDev ${account}`, body: { token } });
  }
  await api('dba', `/api/v1/gates/${gate}/activate`, { method: 'POST', body: {} });
  await api('dba', `/api/v1/gates/${gate}`, { method: 'DELETE', expected: 409 });
  const readPolicy = await verifyCirclePolicy(api, sites, dbaDir, gate, owner, helpers);

  // Use DBA's existing implementation to enroll and prove possession; no custom signing.
  const { generateKeyPair, exportPublicJwk, signJws, createProof } = await import(pathToFileURL(`${dbaDir}/packages/verify/src/index.js`).href);
  const pair = await generateKeyPair(false), publicJwk = await exportPublicJwk(pair.publicKey);
  const action = 'hashbin:content:delete';
  const ticket = await signJws({ typ: 'dba-enroll+jwt', jwk: publicJwk }, {
    iat: Math.floor(Date.now() / 1000), aud: [audience('hashbin')],
    grants: [{ actions: [action], require: { gates: [{ any: [gate], timeout_s: 180 }] } }],
    device: { name: 'Phase 2 local check', kind: 'server' },
  }, pair.privateKey);
  const started = await api('dba', '/api/v1/enrollments', { method: 'POST', auth: '', body: { request: ticket } });
  const issued = await api('dba', '/api/v1/enrollments/approve', { method: 'POST', body: { request: started.request } });
  const verifier = await api('dba', '/api/v1/keys', { method: 'POST', auth: 'LocalDev operator', body: { name: 'Local phase 2 verifier', scopes: ['authorize'] } });
  const ask = async () => {
    const url = `${SERVICES.hashbin}/api/content`;
    const proof = await createProof({ privateKey: pair.privateKey, publicJwk, method: 'POST', url, credential: issued.credential });
    return api('dba', '/api/v1/authorize', { method: 'POST', auth: `ApiKey ${verifier.secret}`, body: { credential: issued.credential, proof, request: { method: 'POST', url }, audience: audience('hashbin'), action } });
  };

  // A real broker-enrolled Cronly job holds only an encrypted, invented practice alert.
  const topic = '@phase2owner/circle_alert';
  const topicPath = `/v1/topics/${encodeURIComponent(topic)}`;
  const policy = { public_read: false, allowed_readers: [reader.account_id], deny_transports: ['sms', 'voice', 'email'] };
  await api('subetha', topicPath, { method: 'PUT', auth: pubAuth, body: { policy }, expected: 201 });
  const job = 'phase2-reminder', jobPath = `/api/jobs/${job}`, oncePath = `${jobPath}/once`;
  const reminder = await prepareEncryptedReminder();
  await api('cronly', `/api/actions/${job}`, { method: 'PUT', body: { type: 'http', method: 'POST', url: `${SERVICES.subetha}/${topic}`, headers: { Authorization: `{{dba.${audience('subetha')}}}`, 'Content-Type': 'text/plain' }, body: reminder.envelope } });
  assert.equal((await api('cronly', `/api/actions/${job}`)).value.body, reminder.envelope, 'The stored job must hold ciphertext only');
  await api('cronly', jobPath, { method: 'PUT', body: { action: job, cron: null, budget: { month: 100000 } } });
  const access = { aud: [audience('subetha')], grants: [{ actions: ['subetha:publish'], resources: [topic], limits: { spend_usd_per_month: 1 } }], lifetime_seconds: 3600 };
  const pending = await api('cronly', `${jobPath}/dba`, { method: 'POST', id: 'broker-enrollment', body: { access } });
  const approval = new URL(pending.approval_url); assert.equal(approval.origin, sites.dba);
  await api('dba', '/api/v1/enrollments/approve', { method: 'POST', body: { request: approval.hash.slice(1) } });
  assert.equal((await api('cronly', `${jobPath}/dba/finish`, { method: 'POST', id: 'broker-finish', body: {} })).status, 'active');
  const schedule = async (id, at) => {
    const body = { at, input: { case: 'local-acceptance' } };
    const quote = await api('cronly', `${oncePath}?dry_run=1`, { method: 'POST', body });
    const reviewed = { ...body, definition_hash: quote.definition_hash, execution_limit_microdollars: quote.execution_quote_microdollars };
    const result = await api('cronly', oncePath, { method: 'POST', id, body: reviewed });
    const replay = await api('cronly', oncePath, { method: 'POST', id, body: reviewed });
    assert.equal(replay.once.id, result.once.id, 'A lost scheduling reply must not create another run');
    return result.once;
  };

  // Quote before the live run starts Cronly's per-job one-minute cooldown.
  await verifyCronlyAdapter(api, sites, job);
  await verifyReminderSetup(api, sites, dbaDir, pubAuth, readAuth, reader.account_id);

  const first = await ask(); assert.equal(first.code, 'gate_pending');
  const requestId = first.gate_request.id;
  await readPolicy();
  assert.equal((await ask()).code, 'gate_pending', 'Reading circle policy cannot approve an action');
  await api('dba', `/api/v1/gate-requests/${requestId}/answer`, { method: 'POST', body: { gate, decision: 'allow' }, expected: 403 });
  const invite = async account => (await until(() => api('dba', '/api/v1/group-invites', { auth: `LocalDev ${account}` }), value => value.items.length > 0, 'circle request inbox')).items[0];
  const bob = await invite(helpers[0]), carol = await invite(helpers[1]);
  assert.equal(bob.not_before, carol.not_before);
  const answer = (account, id, decision) => api('dba', `/api/v1/group-invites/${id}/answer`, { method: 'POST', auth: `LocalDev ${account}`, body: { decision } });
  await answer(helpers[0], bob.id, 'allow');
  assert.equal((await ask()).code, 'gate_pending', 'One helper cannot satisfy two approvals');
  const at = new Date(Date.now() + 6000).toISOString();
  const cancelled = await schedule('cancelled-reminder', at);
  await api('cronly', `${oncePath}/${cancelled.id}`, { method: 'DELETE' });
  assert.equal((await ask()).code, 'gate_pending', 'Cancelling a Cronly reminder cannot cancel a DBA wait');
  await answer(helpers[1], carol.id, 'allow');
  assert.equal((await ask()).code, 'gate_pending', 'Full approval cannot skip the minimum wait');
  const live = await schedule('live-reminder', at);
  const dispatched = await until(() => api('cronly', `${oncePath}/${live.id}`), value => value.once.state === 'dispatched', 'real one-shot alarm', 30000, CRONLY_POLL_MS);
  const run = await until(() => api('cronly', `/api/runs/${encodeURIComponent(dispatched.once.run_id)}`), value => !['queued', 'running'].includes(value.result.status), 'queued SubEtha delivery', 30000, CRONLY_POLL_MS);
  assert.equal(run.result.status, 'success', `Reminder run failed (${run.result.error || run.result.http_status})`);
  assert(run.result.created_at >= Date.parse(at), 'The reminder executed early');
  assert.equal((await ask()).code, 'gate_pending', 'A successful reminder cannot approve the still-waiting action');
  const response = await fetch(`${sites.subetha}/${topic}/json?poll=1`, { headers: { Authorization: readAuth }, redirect: 'error', signal: AbortSignal.timeout(10000) });
  assert.equal(response.status, 200);
  const messages = (await response.text()).trim().split('\n').map(line => JSON.parse(line)).filter(value => value.event === 'message');
  assert.equal(messages.length, 1, 'Exactly one reminder must arrive; the cancelled run must send nothing');
  await reminder.verifyReceived(messages[0].message);
  assert(Date.now() - Date.parse(at) < 120000, 'Local inbox delivery exceeded the two-minute test bound');
  assert.equal((await api('cronly', `${oncePath}/${cancelled.id}`)).once.state, 'cancelled');
  assert.equal((await api('cronly', `/api/runs?job=${job}`)).items.length, 1);
  const allowed = await until(ask, value => value.allow === true, 'server minimum wait', 45000);
  assert(Date.now() >= bob.not_before); assert.equal(allowed.gates[0].approvers.length, 2);
  console.log('ok distinct circle approvals, server wait, one-shot replay/cancel, encrypted alert opened by a second account; wrong key/reflection/replay rejected');

  // A fresh request can be vetoed. A previous approval or alert cannot carry it through.
  assert.equal((await ask()).code, 'gate_pending');
  if (browserCheck) await browserCheck({ api, sender: publisher, receiver: reader,
    checkProtection: async () => assert.equal((await ask()).code, 'gate_pending', 'Signed identity answers cannot satisfy DBA circle approvals') });
  const nextBob = await until(() => api('dba', '/api/v1/group-invites', { auth: `LocalDev ${helpers[0]}` }), value => value.items.some(item => item.id !== bob.id), 'fresh circle request');
  await answer(helpers[0], nextBob.items.find(item => item.id !== bob.id).id, 'deny');
  assert.equal((await ask()).code, 'gate_denied');

  const quote = await api('dba', `/api/v1/circles/${gate}/change-quote`);
  const change = await api('dba', `/api/v1/circles/${gate}/changes`, { method: 'POST', id: 'remove-helper', body: { version: quote.version, max_cost_microdollars: quote.price_microdollars, n: 1, remove_members: [helpers[0]] } });
  const announced = await until(() => api('dba', `/api/v1/circles/${gate}/changes/${change.id}`), value => value.status === 'waiting', 'durable weakening announcements');
  assert(announced.effective_at >= announced.requested_at + 86400000, 'Weakening must wait a full announced day');
  const waitingPolicy = await readPolicy();
  assert.equal(waitingPolicy.gate.n, 2); assert.equal(waitingPolicy.gate.member_count, 2);
  assert.equal(waitingPolicy.pending_change.id, change.id); assert.equal(waitingPolicy.pending_change.status, 'waiting');
  assert.equal(waitingPolicy.pending_change.weakening, true);
  assert.equal(waitingPolicy.pending_change.effective_at, announced.effective_at);
  assert(waitingPolicy.pending_change.effective_at >= waitingPolicy.pending_change.announced_at + 86400000);
  await assert.rejects(readPolicy.check, /circle check/, 'The app must refuse a pending policy change');
  for (const account of helpers) assert((await api('dba', '/api/v1/circle-notices', { auth: `LocalDev ${account}` })).items.some(item => item.change === change.id));
  assert.equal((await api('dba', `/api/v1/circles/${gate}`)).members.length, 2);
  await api('dba', `/api/v1/circles/${gate}/members/${helpers[0]}/sharing`, { method: 'PUT', body: { enabled: false } });
  const circle = await api('dba', `/api/v1/circles/${gate}`);
  assert.equal(circle.members.length, 2); assert.equal(circle.members.find(member => member.account === helpers[0]).sharing, false);
  const stoppedPolicy = await readPolicy();
  assert.equal(stoppedPolicy.gate.approval_authority_count, 2);
  assert.equal(stoppedPolicy.gate.receiving_approver_count, 1); assert.equal(stoppedPolicy.gate.receiving_veto_count, 1);
  assert.equal(stoppedPolicy.pending_change.effective_at, announced.effective_at);
  assert.equal((await api('dba', `/api/v1/circles/${gate}/changes/${change.id}`)).effective_at, announced.effective_at);
  await api('dba', `/api/v1/circles/${gate}/changes/${change.id}`, { method: 'DELETE' });
  assert.equal((await api('dba', `/api/v1/circles/${gate}`)).n, 2);
  const cancelledPolicy = await readPolicy();
  assert.equal(cancelledPolicy.pending_change, null); assert.equal(cancelledPolicy.gate.n, 2);
  await assert.rejects(readPolicy.check, /circle check/, 'The app must refuse an unavailable approval quorum');
  await api('dba', `/api/v1/circles/${gate}/members/${helpers[0]}/sharing`, { method: 'PUT', body: { enabled: true } });
  assert.equal((await readPolicy.check()).n, 2);
  console.log('ok scoped policy reports announced weakening, unchanged approval authority after disclosure stop and cancelled weakening');
  console.log('ok fresh-request veto, durable 24-hour removal announcement, immediate disclosure stop without shortened protection');
  await verifySubethaAdapter(api, sites, pubAuth, readAuth, reader.account_id);
  await verifyDeviceAlerts(api, sites, dbaDir, publisher, reader);
}
