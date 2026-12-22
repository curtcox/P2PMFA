/** Actual scoped DBA/SubEtha contracts. No push is sent to an external push service. */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createProviderHttp } from '../app/js/providers/http.js';
import { createSubethaAdapter } from '../app/js/providers/subetha.js';
import { createSubethaSetup } from '../app/js/providers/subetha-setup.js';
import { localProviderOptions } from './phase2-adapters.mjs';
import { prepareSignedPractice } from './phase2-alert.mjs';
import { SERVICES, audience } from '../app/js/services.js';

export async function verifyDeviceAlerts(api, sites, dbaDir, sender, receiver) {
  const topic = '@phase2bob/device_inbox';
  await api('subetha', `/v1/topics/${encodeURIComponent(topic)}`, { method: 'PUT', auth: `Bearer ${receiver.token}`, expected: 201,
    body: { policy: { public_read: false, allowed_readers: [sender.account_id], allowed_publishers: [sender.account_id],
      allow_transports: ['poll', 'webpush'], retention_s: 600, max_cost_per_message_micros: 10000 } } });
  const sdk = await import(pathToFileURL(`${dbaDir}/packages/verify/src/index.js`).href);
  const enroll = async (account, actions) => {
    const keys = await sdk.generateKeyPair(false), jwk = await sdk.exportPublicJwk(keys.publicKey);
    const request = await sdk.signJws({ typ: 'dba-enroll+jwt', jwk }, { iat: Math.floor(Date.now() / 1000), aud: [audience('subetha')],
      device: { name: 'P2PMFA scoped device checkpoint', kind: 'browser' },
      grants: [{ actions, resources: [topic], limits: { spend_usd_per_month: 1 } }],
    }, keys.privateKey);
    const started = await api('dba', '/api/v1/enrollments', { method: 'POST', auth: '', body: { request } });
    const issued = await api('dba', '/api/v1/enrollments/approve', { method: 'POST', auth: `LocalDev ${account}`, body: { request: started.request } });
    const { controls } = localProviderOptions(sites, '');
    return { controls, signedTransport: async (url, options) => {
      const u = new URL(url); assert.equal(u.origin, SERVICES.subetha);
      assert(!new Headers(options.headers).has('Authorization'), 'The app-side transport must not receive credentials');
      // The disposable verifier receives the mapped loopback URL. Production frames sign
      // the canonical HTTPS request; only this local harness signs its actual local URL.
      const localUrl = `${sites.subetha}${u.pathname}${u.search}`;
      const proof = await sdk.createProof({ privateKey: keys.privateKey, publicJwk: jwk, method: options.method, url: localUrl, credential: issued.credential });
      const response = await fetch(`${sites.subetha}${u.pathname}${u.search}`, { ...options,
        headers: { ...options.headers, Authorization: `DBA ${issued.credential}`, DPoP: proof } });
      if (response.status >= 400 && u.pathname === '/v1/whoami') {
        const error = await response.clone().json().catch(() => ({}));
        const code = ['code', 'error', 'dba_code', 'reason'].map(key => error[key]).filter(value => typeof value === 'string' && /^[a-z_]{1,80}$/.test(value)).join('/');
        throw new Error(`Device identity check: HTTP ${response.status} (${code})`);
      }
      return new Response(response.body, { status: response.status, headers: response.headers });
    } };
  };
  const sending = await enroll('phase2-owner', ['subetha:publish', 'subetha:subscribe']);
  const receiving = await enroll('phase2-bob', ['subetha:subscribe', 'subetha:notify']);
  const receiverBinding = { topic, actorHandle: 'phase2bob', purpose: 'receive', topology: 'receiver-inbox', peerAccountId: sender.account_id };
  const signal = new AbortController().signal;
  await createSubethaSetup(receiverBinding, receiving).check({ signal });
  const request = createProviderHttp('subetha', receiving);
  await assert.rejects(request('/v1/tokens', { signal }), /not confirmed/);
  await assert.rejects(request('/v1/topics', { signal }), /not confirmed/);
  const browserKey = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const address = JSON.stringify({ endpoint: 'https://push.example.invalid/phase2-test-only', keys: {
    p256dh: Buffer.from(await crypto.subtle.exportKey('raw', browserKey.publicKey)).toString('base64url'),
    auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
  } });
  const body = { kind: 'webpush', address, topics: [topic], name: 'Local checkpoint only' };
  const quote = await request('/v1/endpoints?dry_run=1', { method: 'POST', body, signal });
  assert.equal(quote.dry_run, true);
  assert.equal((await request('/v1/endpoints', { signal })).endpoints.length, 0, 'A quote must not register an endpoint');
  const created = await request('/v1/endpoints', { method: 'POST', body, signal, accepted: [200, 201] });
  assert(created.owner_device.startsWith('dba:')); assert.equal(created.kind, 'webpush');
  assert.equal((await request('/v1/endpoints', { signal })).endpoints[0].id, created.id);
  assert.equal((await request('/v1/endpoints', { method: 'POST', body, signal })).id, created.id, 'Same browser address must reuse its endpoint');
  await assert.rejects(createProviderHttp('subetha', sending)(`/v1/endpoints/${created.id}`, { method: 'DELETE', signal }), /not confirmed/);
  // Delete before publishing: the local checkpoint must never contact the invented push host.
  await request(`/v1/endpoints/${created.id}`, { method: 'DELETE', signal });
  assert.equal((await request('/v1/endpoints', { signal })).endpoints.length, 0);
  const reminder = await prepareSignedPractice();
  const senderBinding = { topic, actorHandle: 'phase2owner', topology: 'receiver-inbox' };
  const accepted = await createSubethaAdapter(senderBinding, sending).publish(reminder.outgoing, { signal });
  const inbox = await createSubethaAdapter(receiverBinding, receiving).poll({ signal });
  assert.equal(inbox[0].id, accepted.receiptId);
  await reminder.verifyReceived(inbox[0].envelope);
  console.log('ok actual DBA devices: owned policy read without admin, receiver-owned signed A4 inbox, quoted/idempotent push registration, device isolation and readback-confirmed removal; no external push');
}
