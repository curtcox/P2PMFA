import { describe, expect, it, vi } from 'vitest';
import { createDbaClient, subethaDeviceGrants, coversSubethaRequest } from '../../app/js/providers/dba-frame.js';
import { createProviderHttp } from '../../app/js/providers/http.js';
import { providerFixture, signal } from './provider-helpers.js';

const HELLO = { type: 'ready', v: 1, release: '1.6', embedder: 'https://app.p2pmfa.org', storage: 'persistent' };
const APPROVED = () => ({ type: 'connected', audiences: ['subetha.us'], grants: [], expires_at: Math.floor(Date.now() / 1000) + 600 });

/** The real kit client over a port the test plays. `open()` finishes the handshake and the approval. */
function fixture(profile = {}) {
  const sent = [], port = { postMessage: m => sent.push(m), close: vi.fn() }, show = vi.fn(), remove = vi.fn();
  const client = createDbaClient(() => ({ port, show, hide() {}, remove }), { embedder: 'https://app.p2pmfa.org', ...profile });
  const receive = data => port.onmessage({ data }), sentType = type => vi.waitFor(() => { const m = sent.findLast(x => x.type === type); if (!m) throw new Error(type); return m; });
  const open = async ({ hello = HELLO, approved = { ...APPROVED(), audiences: [profile.audience || 'subetha.us'] } } = {}) => {
    const pending = client.connect(subethaDeviceGrants(['@person/inbox'])); pending.catch(() => {});
    await sentType('hello'); receive(hello);
    if (hello === HELLO) { await sentType('connect'); receive(approved); }
    await pending;
  };
  return { sent, port, client, receive, open, show, remove, sentType };
}

describe('DBA frame boundary', () => {
  it('pins release 1.6, and circle checks to only the exact own-origin policy GET', async () => {
    const gate = 'gate_0123456789ABCDEF', f = fixture({ audience: 'hashbin.org', circlePolicyGate: gate });
    await f.open();
    for (const [url, method] of [[`https://devicebasedauth.org/api/v1/circles/${gate}`, 'GET'],
      [`https://devicebasedauth.org/api/v1/circles/${gate}/policy?x=1`, 'GET'],
      ['https://devicebasedauth.org/api/v1/circles/gate_other123/policy', 'GET'],
      [`https://devicebasedauth.org/api/v1/circles/${gate}/policy`, 'POST']]) {
      await expect(f.client.request(url, { method, headers: {}, signal: signal() })).rejects.toThrow();
    }
    const controller = new AbortController(), url = `https://devicebasedauth.org/api/v1/circles/${gate}/policy`;
    const pending = f.client.request(url, { method: 'GET', headers: { Accept: 'application/json' }, signal: controller.signal });
    expect(f.sent.at(-1)).toMatchObject({ type: 'request', url, method: 'GET' });
    controller.abort(); await expect(pending).rejects.toThrow(); f.client.disconnect();
    const wrong = fixture({ audience: 'hashbin.org', circlePolicyGate: gate });
    await expect(wrong.open({ hello: { ...HELLO, release: '1.5' } })).rejects.toThrow('not confirmed');
    expect(wrong.remove).toHaveBeenCalled();
  });
  it('accepts a saved approval that covers the route and refuses one missing an action, topic or limit', () => {
    const requested = subethaDeviceGrants(['@person/inbox'], { readOnly: true, monthlyDollars: 0.10 });
    const approved = { audiences: ['subetha.us'], grants: requested.map(({ audience: _a, ...g }) => structuredClone(g)) };
    const check = change => { const value = structuredClone(approved); change(value); return coversSubethaRequest(value, requested); };
    for (const same of [() => {}, value => { value.grants[0].limits.spend_usd_per_month = 1; }, value => { value.grants[0].limits.spend_usd_per_month = 0.01; },
      value => { value.grants[0].actions.push('subetha:notify'); }, value => { value.grants[0].resources.unshift('@person/other'); },
      value => { value.grants.unshift({ actions: ['subetha:publish'], resources: ['@person/out'], limits: { spend_usd_per_month: 1 } }); },
    ]) expect(check(same)).toBe(true);
    for (const missing of [value => { delete value.grants; }, value => { value.grants = []; }, value => { value.grants[0].actions = ['subetha:publish']; },
      value => { value.grants[0].resources = ['@person/other']; }, value => { delete value.grants[0].resources; },
      value => { delete value.grants[0].limits; }, value => { value.grants[0].limits.spend_usd_per_month = -1; },
      // One grant must cover the whole request; two halves do not.
      value => { value.grants = [{ ...value.grants[0], resources: [] }, { ...value.grants[0], actions: [] }]; },
    ]) expect(check(missing)).toBe(false);
  });
  it('asks for exact topics, limited actions and a bounded budget; no session/admin permission', () => {
    expect(subethaDeviceGrants(['@person/inbox'], { receive: true })).toEqual([{ audience: 'subetha.us',
      actions: ['subetha:subscribe', 'subetha:notify'], resources: ['@person/inbox'], limits: { spend_usd_per_month: 1 } }]);
    expect(subethaDeviceGrants(['@person/inbox'], { readOnly: true })[0].actions).toEqual(['subetha:subscribe']);
    for (const topics of [[], ['*'], ['https://elsewhere'], ['@person/*']]) expect(() => subethaDeviceGrants(topics)).toThrow();
    expect(() => subethaDeviceGrants(['@person/inbox'], { monthlyDollars: 100 })).toThrow();
  });

  it('pins ready to the exact release and embedder, shows approval and buffers bounded response bytes', async () => {
    const f = fixture(), connected = f.open({ approved: { type: 'show', reason: 'approve', height: 450 } });
    await vi.waitFor(() => expect(f.show).toHaveBeenCalledWith(450));
    f.receive(APPROVED()); await connected;
    const pending = f.client.request('https://subetha.us/v1/whoami', { method: 'GET', headers: { Accept: 'application/json' }, signal: signal() });
    const request = f.sent.find(m => m.type === 'request');
    expect(request.headers).toEqual({ accept: 'application/json' });
    f.receive({ type: 'head', id: request.id, status: 200, headers: { 'content-type': 'application/json' } });
    f.receive({ type: 'chunk', id: request.id, bytes: new TextEncoder().encode('{"handle":"person"}') });
    f.receive({ type: 'end', id: request.id });
    expect(await (await pending).json()).toEqual({ handle: 'person' });
    f.client.disconnect(); expect(f.port.close).toHaveBeenCalled();
  });

  it('reveals a gate panel measured inside a hidden frame without losing the pending request', async () => {
    const f = fixture(); await f.open();
    const pending = f.client.request('https://subetha.us/', { method: 'GET', headers: {}, signal: signal() });
    const id = f.sent.find(m => m.type === 'request').id;
    f.receive({ type: 'status', state: 'gate_pending' });
    f.receive({ type: 'show', reason: 'gate', height: 0 });
    expect(f.show).toHaveBeenCalledWith(0); expect(f.port.close).not.toHaveBeenCalled();
    f.receive({ type: 'show', reason: 'gate', height: 420 });
    expect(f.show).toHaveBeenLastCalledWith(420);
    f.receive({ type: 'head', id, status: 200, headers: {} });
    f.receive({ type: 'end', id });
    expect((await pending).status).toBe(200); f.client.disconnect();
    for (const height of [-1, 1601, Infinity, '0']) {
      const invalid = fixture(); await invalid.open();
      invalid.receive({ type: 'show', reason: 'gate', height });
      expect(invalid.port.close).toHaveBeenCalled();
    }
  });

  it('rejects foreign ready, secret-bearing replies, malformed sequencing and oversized responses', async () => {
    await expect(fixture().open({ hello: { ...HELLO, embedder: 'https://other' } })).rejects.toThrow('not confirmed');
    for (const approved of [{ ...APPROVED(), expires_at: 1 }, { ...APPROVED(), audiences: ['cronly.org'] }]) await expect(fixture().open({ approved })).rejects.toThrow('not confirmed');
    await expect(fixture({ validateConnection: () => false }).open()).rejects.toThrow('not confirmed');
    for (const bad of [{ type: 'head', status: 200, headers: { authorization: 'DBA secret' } },
      { type: 'head', status: 200, headers: { 'content-length': '262145' } }, { type: 'end' },
      { type: 'chunk', bytes: new Uint8Array(262145) }]) {
      const f = fixture(); await f.open();
      const pending = f.client.request('https://subetha.us/', { method: 'GET', headers: {}, signal: signal() });
      const id = f.sent.find(m => m.type === 'request').id;
      f.receive({ ...bad, id });
      await expect(pending).rejects.toThrow('not confirmed'); expect(f.port.close).toHaveBeenCalled();
    }
  });

  it('forwards abort and never signs another origin or accepts authorization from the app', async () => {
    const f = fixture(); await f.open();
    for (const [url, headers] of [['https://other/', {}], ['https://subetha.us/', { Authorization: 'Bearer secret' }]]) {
      await expect(f.client.request(url, { method: 'GET', headers, signal: signal() })).rejects.toThrow();
    }
    const controller = new AbortController();
    const pending = f.client.request('https://subetha.us/', { method: 'GET', headers: {}, signal: controller.signal });
    const id = f.sent.find(m => m.type === 'request').id;
    controller.abort(); await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(f.sent).toContainEqual({ type: 'abort', id }); f.client.disconnect();
  });

  it('stops waiting for an approval when the page stops, and takes the frame away', async () => {
    const f = fixture(), controller = new AbortController(), waiting = f.client.connect([], { signal: controller.signal });
    await f.sentType('hello'); controller.abort(); await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
    f.client.disconnect(); expect(f.remove).toHaveBeenCalled(); expect(f.port.close).toHaveBeenCalled();
    await expect(f.client.connect([])).rejects.toThrow('not confirmed');
    await expect(f.client.request('https://subetha.us/', { method: 'GET', headers: {}, signal: signal() })).rejects.toThrow('not confirmed');
  });

  it('drops a request in flight before disconnecting', async () => {
    const f = fixture(); await f.open();
    const pending = f.client.request('https://subetha.us/', { method: 'GET', headers: {}, signal: signal() }); pending.catch(() => {});
    const { id } = await f.sentType('request');
    f.client.disconnect();
    expect(f.sent.slice(-2)).toEqual([{ type: 'abort', id }, { type: 'disconnect' }]);
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('runs signed transport through the same sharing guard without exposing credentials', async () => {
    const f = providerFixture(() => {}), signedTransport = vi.fn(async () => Response.json({ handle: 'person' }));
    const request = createProviderHttp('subetha', { controls: f.controls, signedTransport });
    expect(await request('/v1/whoami', { signal: signal() })).toEqual({ handle: 'person' });
    expect(signedTransport.mock.calls[0][1].headers).not.toHaveProperty('Authorization');
    f.controls.stopAll(); await expect(request('/v1/whoami', { signal: signal() })).rejects.toMatchObject({ name: 'AbortError' });
    expect(signedTransport).toHaveBeenCalledTimes(1);
  });
});
