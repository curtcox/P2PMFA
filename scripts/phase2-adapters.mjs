/** Real local provider contracts. The harness adds the local account's authorization where the DBA frame would sign;
 * the app-side code never receives it. Test consent and loopback mapping never enable the app. */
import assert from 'node:assert/strict';
import { createSharingControls } from '../app/js/sharing.js';
import { DISCLOSURES } from '../app/js/disclosures.js';
import { createSubethaAdapter } from '../app/js/providers/subetha.js';
import { createSubethaSetup } from '../app/js/providers/subetha-setup.js';
import { createCronlyAdapter } from '../app/js/providers/cronly.js';
import { prepareEncryptedReminder } from './phase2-alert.mjs';
import { SERVICES, audience } from '../app/js/services.js';

export function localProviderOptions(sites, authorization) {
  const values = new Map();
  const statement = structuredClone(DISCLOSURES.find(item => item.feature === 'circle-alerts'));
  statement.panel.modes = ['own-account']; // Explicit invented local test consent only.
  const controls = createSharingControls({ statements: [statement], events: new EventTarget(),
    storage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }, record: async () => {},
  });
  controls.allow('circle-alerts', 'own-account', controls.state().revision);
  return {
    controls,
    signedTransport: async (url, options) => {
      assert(!new Headers(options.headers).has('Authorization'), 'The app-side transport must not hold credentials');
      const target = new URL(url), site = { [audience('subetha')]: 'subetha', [audience('cronly')]: 'cronly' }[target.hostname];
      assert(site && target.protocol === 'https:' && target.origin === `https://${target.hostname}`);
      const local = new URL(sites[site]); assert.equal(local.protocol, 'http:'); assert.equal(local.hostname, 'localhost');
      const response = await fetch(`${local.origin}${target.pathname}${target.search}`,
        { ...options, headers: { ...options.headers, Authorization: authorization } });
      // Local failures expose only status and a bounded machine code, never response data.
      if (response.status !== 200 && response.status !== 404) {
        const failure = await response.json().catch(() => ({}));
        const code = typeof failure.code === 'string' && /^[a-z_]{1,80}$/.test(failure.code) ? failure.code : 'unknown';
        throw new Error(`${site} adapter ${options.method}: HTTP ${response.status} (${code})`);
      }
      // Adapt URL metadata for this explicit canonical-host-to-loopback test mapping only.
      return new Response(response.body, { status: response.status, headers: response.headers });
    },
  };
}

export async function verifySubethaAdapter(api, sites, pubAuth, readAuth, readerAccount) {
  const topic = '@phase2owner/adapter_alert';
  await api('subetha', `/v1/topics/${encodeURIComponent(topic)}`, { method: 'PUT', auth: pubAuth,
    body: { policy: { public_read: false, allowed_readers: [readerAccount], allow_transports: ['poll'], retention_s: 600, max_cost_per_message_micros: 10000 } }, expected: 201 });
  const senderToken = await api('subetha', '/v1/tokens', { method: 'POST', auth: pubAuth,
    body: { scopes: ['topics', `publish:${topic}`, `subscribe:${topic}`], daily_cap_usd: 0.05, expires_in_s: 3600 }, expected: 201 });
  const readerToken = await api('subetha', '/v1/tokens', { method: 'POST', auth: readAuth,
    body: { scopes: [`subscribe:${topic}`], daily_cap_usd: 0.05, expires_in_s: 3600 }, expected: 201 });
  const senderAuthorization = `Bearer ${senderToken.token}`, readerAuthorization = `Bearer ${readerToken.token}`;
  const preflight = await fetch(sites.subetha, { method: 'OPTIONS', headers: {
    Origin: SERVICES.app, 'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'authorization, content-type, idempotency-key',
  }, redirect: 'error', signal: AbortSignal.timeout(10000) });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), SERVICES.app);
  for (const header of ['authorization', 'content-type', 'idempotency-key']) {
    assert(preflight.headers.get('access-control-allow-headers').split(',').map(value => value.trim().toLowerCase()).includes(header));
  }
  const reminder = await prepareEncryptedReminder(), row = reminder.outgoing;
  const options = localProviderOptions(sites, senderAuthorization), realTransport = options.signedTransport;
  await createSubethaSetup({ topic, actorHandle: 'phase2owner', purpose: 'send', readerAccountId: readerAccount }, options).check({ signal: new AbortController().signal });
  let lost = false;
  options.signedTransport = async (url, init) => {
    const response = await realTransport(url, init);
    if (init.method === 'POST' && !lost) {
      assert.equal(response.status, 200, 'Local adapter publish must succeed before its reply is deliberately lost');
      lost = true; await response.body?.cancel(); throw new Error('Invented lost publish reply');
    }
    return response;
  };
  const adapter = createSubethaAdapter({ topic, actorHandle: 'phase2owner' }, options);
  const signal = new AbortController().signal;
  await assert.rejects(adapter.publish(row, { signal }), /lost publish reply/);
  const recovered = await adapter.reconcile(row, { signal });
  assert.equal(recovered.outcome, 'delivered');
  assert.deepEqual(await adapter.publish(row, { signal }), recovered, 'Explicit same-key replay must return the same verified receipt');
  const response = await fetch(`${sites.subetha}/${topic}/json?poll=1`, { headers: { Authorization: readAuth }, redirect: 'error', signal: AbortSignal.timeout(10000) });
  assert.equal(response.status, 200);
  const messages = (await response.text()).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  assert.equal(messages.length, 1, 'Lost-reply recovery and explicit replay must not publish another message');
  assert.equal(messages[0].id, recovered.receiptId);
  const readerAdapter = createSubethaAdapter({ topic, actorHandle: 'phase2bob' }, localProviderOptions(sites, readerAuthorization));
  const polled = await readerAdapter.poll({ signal });
  assert.equal(polled.length, 1);
  assert.equal(polled[0].id, recovered.receiptId);
  await reminder.verifyReceived(polled[0].envelope);
  const different = await prepareEncryptedReminder();
  await assert.rejects(adapter.publish({ ...row, envelope: different.envelope }, { signal }));
  console.log('ok actual SubEtha adapter: limited sender/reader tokens, browser CORS, private topic check, lost POST reply reconciled by exact stored ciphertext, reader poll verified, same-key replay has one message, conflicting payload refused');
}

export async function verifyCronlyAdapter(api, sites, job, auth = 'LocalDev phase2-owner') {
  const options = localProviderOptions(sites, auth), realTransport = options.signedTransport;
  let lost = false, creates = 0;
  options.signedTransport = async (url, init) => {
    if (init.method === 'POST' && !url.includes('dry_run=1')) creates += 1;
    const response = await realTransport(url, init);
    if (init.method === 'POST' && !url.includes('dry_run=1') && !lost) {
      assert.equal(response.status, 200, 'Local Cronly schedule must succeed before its reply is deliberately lost');
      lost = true; await response.body?.cancel(); throw new Error('Invented lost schedule reply');
    }
    return response;
  };
  const adapter = createCronlyAdapter({ job, maxLimitMicrodollars: 1_000_000 }, options);
  const signal = new AbortController().signal;
  const at = new Date(Date.now() + 60_000).toISOString();
  const input = { case: 'adapter-check' };
  const quote = await adapter.quote({ at, input }, { signal });
  const operationId = crypto.randomUUID();
  const request = { operationId, at, input, definitionHash: quote.definitionHash, executionLimitMicrodollars: quote.executionQuoteMicrodollars };
  await assert.rejects(adapter.schedule(request, { signal }), /lost schedule reply/);
  const scheduled = await adapter.reconcile(request, { signal });
  assert.equal(scheduled.outcome, 'scheduled');
  assert.equal(creates, 1, 'Recovery must not schedule or re-arm a reminder');
  const oncePath = `/api/jobs/${job}/once`;
  const before = (await api('cronly', oncePath, { auth })).items.length;
  assert.deepEqual(await adapter.reconcile({ ...request, operationId: crypto.randomUUID() }, { signal }), { outcome: 'unknown' });
  assert.equal((await api('cronly', oncePath, { auth })).items.length, before, 'Unknown dry-run reconciliation must not create a reminder');
  await assert.rejects(adapter.reconcile({ ...request, input: { case: 'conflicting-input' } }, { signal }), /409/);
  assert.equal((await adapter.schedule(request, { signal })).onceId, scheduled.onceId, 'Explicit same-key replay retains the original identity');
  assert.equal((await api('cronly', oncePath, { auth })).items.length, before);
  const status = await adapter.status(scheduled.onceId, { signal });
  assert.equal(status.outcome, 'found');
  assert.equal(status.onceId, scheduled.onceId);
  const cancelled = await adapter.cancel(scheduled.onceId, { signal });
  assert.equal(cancelled.outcome, 'cancelled');
  assert.equal((await adapter.status(scheduled.onceId, { signal })).state, 'cancelled');
  console.log('ok actual Cronly adapter: dry-run quote, lost schedule dry-run recovery without creation, conflicting input refused, replay, readback status and confirmed cancellation');
}
