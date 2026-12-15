/**
 * An invented DBA approval frame. It answers the real frame port messages, so the app's own frame
 * client, request limits and abort handling all run. One frame per browser context; each service
 * host has its own reply function.
 */
import { expect } from '@playwright/test';

const FRAME = `<!doctype html><p>DBA test approval</p><script>
  addEventListener('message', e => {
    if (e.source !== parent || e.data.dba !== 'frame') return;
    const p = e.ports[0];
    p.onmessage = async e => {
      const m = e.data;
      if (m.type === 'hello') p.postMessage({ type: 'ready', v: 1, release: '1.6', embedder: location.ancestorOrigins[0], storage: 'persistent' });
      if (m.type === 'connect') {
        p.postMessage({ type: 'show', reason: 'approve', height: 220 });
        const c = await dbaFixture(m);
        p.postMessage({ type: 'connected', ...c, expires_at: Math.floor(Date.now() / 1000) + 3600 });
        p.postMessage({ type: 'hide' });
      }
      if (m.type === 'request') try {
        const r = await dbaFixture(m);
        p.postMessage({ type: 'head', id: m.id, status: r.status, headers: { 'content-type': r.contentType } });
        p.postMessage({ type: 'chunk', id: m.id, bytes: new TextEncoder().encode(r.body) });
        p.postMessage({ type: 'end', id: m.id });
      } catch { p.postMessage({ type: 'error', id: m.id, code: 'network_error' }); }
    };
    p.start();
  });
</script>`;

const frames = new WeakMap();

/**
 * `reply({ method, path, search, body })` returns an object for JSON or a string for NDJSON, or
 * throws to lose the reply. `approve(grants)` can change the grants the person approved.
 * The returned record keeps every connect and the app's own direct requests, which must stay empty.
 */
export async function fakeDbaFrame(context, host, reply, { approve = grants => grants } = {}) {
  let state = frames.get(context);
  if (!state) {
    state = { hosts: new Map(), grants: [], sent: [], direct: [] };
    frames.set(context, state);
    await context.exposeFunction('dbaFixture', async m => {
      state.sent.push(m);
      if (m.type === 'connect') {
        state.grants.push(m.grants);
        const audiences = [...new Set(m.grants.map(g => g.audience))], service = state.hosts.get(audiences[0]);
        return { audiences, grants: service.approve(m.grants.map(({ audience: _a, ...grant }) => grant)) };
      }
      const url = new URL(m.url), service = state.hosts.get(url.host);
      expect(url.protocol).toBe('https:');
      expect(Object.keys(m.headers)).not.toContain('authorization');
      const value = await service.reply({ method: m.method, path: url.pathname, search: url.search, headers: m.headers,
        body: m.body === undefined ? undefined : JSON.parse(m.body) });
      return { status: 200, contentType: typeof value === 'string' ? 'application/x-ndjson' : 'application/json',
        body: typeof value === 'string' ? value : JSON.stringify(value) };
    });
    await context.route('https://devicebasedauth.org/frame/v1.6/', route => route.fulfill({ contentType: 'text/html', body: FRAME }));
  }
  state.hosts.set(host, { reply, approve });
  context.on('request', request => { if (new URL(request.url()).host === host) state.direct.push(request.url()); });
  return state;
}

/** Everything the app stored on this device, as text. */
export const storedText = page => page.evaluate(async () => {
  const db = await (await import('/js/store.js')).openDatabase(), all = [];
  await new Promise(resolve => {
    const tx = db.transaction([...db.objectStoreNames]);
    for (const name of db.objectStoreNames) { const req = tx.objectStore(name).getAll(); req.onsuccess = () => all.push(...req.result); }
    tx.oncomplete = resolve;
  });
  return JSON.stringify([all, { ...localStorage }, { ...sessionStorage }]);
});
