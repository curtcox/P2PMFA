/** Dedicated reminder setup and execution through actual scoped DBA/Cronly/SubEtha contracts. */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createCronlySetup, cronlyReminderGrants, reminderDefinitions, REMINDER_CAP } from '../app/js/providers/cronly-setup.js';
import { createCronlyAdapter } from '../app/js/providers/cronly.js';
import { createSubethaAdapter, publicationFor } from '../app/js/providers/subetha.js';
import { reminderEnvelopeFor } from '../app/js/providers/reminder-receipt.js';
import { localProviderOptions } from './phase2-adapters.mjs';
import { prepareEncryptedReminder } from './phase2-alert.mjs';
import { CRONLY_POLL_MS, until } from './phase2-api.mjs';
import { SERVICES, audience } from '../app/js/services.js';

export async function verifyReminderSetup(api, sites, dbaDir, pubAuth, readAuth, readerAccount) {
  const job = 'p2pmfa-reminder', topic = '@phase2owner/app_reminder', template = reminderDefinitions(job);
  await api('subetha', `/v1/topics/${encodeURIComponent(topic)}`, { method: 'PUT', auth: pubAuth,
    body: { policy: { public_read: false, allowed_readers: [readerAccount], allow_transports: ['poll'], retention_s: 600, max_cost_per_message_micros: 10000 } }, expected: 201 });
  await api('cronly', `/api/actions/${job}`, { method: 'PUT', body: template.action });
  await api('cronly', `/api/jobs/${job}`, { method: 'PUT', body: template.job });
  const access = { aud: [audience('subetha')], grants: [{ actions: ['subetha:publish'], resources: [topic], limits: { spend_usd_per_month: 0.01 } }], lifetime_seconds: 3600 };
  const pending = await api('cronly', `/api/jobs/${job}/dba`, { method: 'POST', id: 'app-reminder-broker', body: { access } });
  const approval = new URL(pending.approval_url); assert.equal(approval.origin, sites.dba);
  await api('dba', '/api/v1/enrollments/approve', { method: 'POST', body: { request: approval.hash.slice(1) } });
  await api('cronly', `/api/jobs/${job}/dba/finish`, { method: 'POST', id: 'app-reminder-finish', body: {} });

  const sdk = await import(pathToFileURL(`${dbaDir}/packages/verify/src/index.js`).href);
  const keys = await sdk.generateKeyPair(false), jwk = await sdk.exportPublicJwk(keys.publicKey);
  const request = await sdk.signJws({ typ: 'dba-enroll+jwt', jwk }, { iat: Math.floor(Date.now() / 1000), aud: [audience('cronly')],
    grants: cronlyReminderGrants(job).map(({ audience: _a, ...g }) => g), device: { name: 'Local app reminder check', kind: 'browser' } }, keys.privateKey);
  const enrollment = await api('dba', '/api/v1/enrollments', { method: 'POST', auth: '', body: { request } });
  const issued = await api('dba', '/api/v1/enrollments/approve', { method: 'POST', body: { request: enrollment.request } });
  const { controls } = localProviderOptions(sites, '');
  let lose = true, creates = 0;
  const options = { controls, signedTransport: async (url, init) => {
    const u = new URL(url); assert.equal(u.origin, SERVICES.cronly); assert(!new Headers(init.headers).has('Authorization'));
    const local = `${sites.cronly}${u.pathname}${u.search}`;
    const proof = await sdk.createProof({ privateKey: keys.privateKey, publicJwk: jwk, method: init.method, url: local, credential: issued.credential });
    const response = await fetch(local, { ...init, headers: { ...init.headers, Authorization: `DBA ${issued.credential}`, DPoP: proof } });
    if (init.method === 'POST' && u.pathname === `/api/jobs/${job}/once` && !u.search) {
      creates++; assert.equal(response.status, 200);
      if (lose) { lose = false; await response.body?.cancel(); throw new Error('Invented lost app reminder reply'); }
    }
    return new Response(response.body, { status: response.status, headers: response.headers });
  } };
  const signal = new AbortController().signal, setup = createCronlySetup(job, options);
  assert.equal(await setup.identity('phase2-owner', { signal }), 'phase2-owner');
  const reviewed = await setup.check({ signal });
  // The scoped credential cannot write definitions, list the account or run another job.
  const denied = await options.signedTransport(`${SERVICES.cronly}/api/jobs/another/once`, { method: 'POST', headers: {}, body: '{}', signal });
  assert.equal(denied.status, 403); await denied.body?.cancel();
  const reminder = await prepareEncryptedReminder();
  const publication = await publicationFor(reminder.outgoing, { topic });
  const at = new Date(Date.now() + 30000).toISOString(), input = { subetha_message: JSON.stringify(publication) };
  const quote = await setup.quote({ at, input }, { signal, definitionHash: reviewed.definitionHash });
  const intent = { operationId: crypto.randomUUID(), at, input, definitionHash: quote.definitionHash, executionLimitMicrodollars: quote.executionQuoteMicrodollars };
  const adapter = createCronlyAdapter({ job, maxLimitMicrodollars: REMINDER_CAP, maxOperationMicrodollars: REMINDER_CAP }, options);
  await assert.rejects(adapter.schedule(intent, { signal }), /Invented lost/);
  const found = await adapter.reconcile(intent, { signal }); assert.equal(found.state, 'scheduled'); assert.equal(creates, 1);
  // Cronly prices scheduling and cancelling alike, so the fee just reviewed is the expected one.
  assert(quote.schedulingFeeMicrodollars > 0);
  assert.equal(await setup.quoteCancellation(found.onceId, { signal }), quote.schedulingFeeMicrodollars);
  // Let this reminder execute; cancellation itself is exercised on the original job.
  await until(() => adapter.status(found.onceId, { signal }), value => value.state === 'dispatched', 'scoped app reminder dispatch', 60000, CRONLY_POLL_MS);
  const inbox = await until(async () => {
    const response = await fetch(`${sites.subetha}/${topic}/json?poll=1`, { headers: { Authorization: readAuth }, signal, redirect: 'error' });
    assert.equal(response.status, 200);
    return (await response.text()).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  }, rows => rows.length === 1, 'scoped app reminder inbox', 30000);
  assert.equal(inbox[0].id, publication.id); assert.deepEqual(inbox[0].route, publication.route);
  const binding = { topic, actorHandle: 'phase2owner' };
  // The app must verify the same exact saved message through read-only adapter receipts.
  const stored = await createSubethaAdapter(binding, localProviderOptions(sites, pubAuth))
    .reconcile(await reminderEnvelopeFor({ operationId: reminder.outgoing.operationId,
      at: new Date(publication.time * 1000).toISOString(), input }, binding), { signal });
  assert.deepEqual(stored, { outcome: 'delivered', receiptId: publication.id });
  await reminder.verifyReceived(inbox[0].message);
  assert.equal(creates, 1);
  console.log('ok app reminder setup: exact definitions, scoped DBA account/job read and run, reviewed fees, encrypted JSON input, lost reply recovered without scheduling again, actual alarm/queue and paired SubEtha receipt');
}
