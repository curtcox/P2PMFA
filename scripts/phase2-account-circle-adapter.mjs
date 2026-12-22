/** App receipts against real local services. Only URLs and authentication are adapted. */
import assert from 'node:assert/strict';
import { bindingGrants, createAccountCircle, verifySetup } from '../app/js/providers/account-circle.js';
import { createCirclePolicy } from '../app/js/providers/circle-policy.js';
import { SERVICES, audience } from '../app/js/services.js';

export function publicCircleSetup(draft) {
  return verifySetup({ version: 1, service: audience('hashbin'), binding: draft.id, gate: draft.gate,
    account_id: draft.service_account, dba_account: draft.account, issuer: draft.issuer,
    price_microdollars: draft.price_microdollars, scopes: draft.scopes }, { allowLocal: true });
}

export async function accountCircleClient({ sites, sdk, enroll, setup, mode, loseActivation = false }) {
  const requested = bindingGrants(setup, mode), audiences = [...new Set(requested.map(g => g.audience))];
  const device = await enroll(requested.map(({ audience: _a, ...grant }) => grant), audiences);
  const signal = new AbortController().signal, sent = [];
  let lost = false;
  const request = async (url, options) => {
    const u = new URL(url), site = { [SERVICES.hashbin]: 'hashbin', [SERVICES.dba]: 'dba' }[u.origin];
    assert(site, 'The app must only address the fixed services');
    assert(!new Headers(options.headers).has('Authorization'));
    const local = sites[site] + u.pathname + u.search;
    const once = async nonce => fetch(local, { ...options, headers: { ...options.headers,
      Authorization: `DBA ${device.credential}`, DPoP: await sdk.createProof({ ...device, method: options.method, url: local, nonce }) } });
    let response = await once();
    if (site === 'dba' && response.status === 401) {
      const value = await response.clone().json();
      if (value.code === 'use_dpop_nonce') { await response.body.cancel(); response = await once(value.dpop_nonce); }
    }
    sent.push({ method: options.method, path: u.pathname, status: response.status });
    if (loseActivation && options.method === 'POST' && u.pathname.endsWith('/activate') && response.status === 200) {
      await response.body.cancel(); lost = true; throw new Error('Invented lost activation success');
    }
    return new Response(response.body, { status: response.status, headers: response.headers });
  };
  const controls = { run: (feature, work) => { assert.equal(feature, 'account-circle'); return work({ signal }); } };
  const adapter = createAccountCircle({ request, controls }), policy = createCirclePolicy({ request, controls, feature: 'account-circle' });
  return { device, sent, get lost() { return lost; },
    call: (action, options) => adapter.call(setup, action, { signal, ...options }),
    policy: expected => policy.check(setup.gate, expected, { signal }) };
}
