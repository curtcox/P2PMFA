/** DBA frame protocol v1.2. Keys, credentials and DPoP proofs stay on DBA's origin. */
import { SERVICES, FRAME_AUDIENCES, audience as host } from '../services.js';

const ORIGIN = SERVICES.dba;
const RELEASE = '1.2';
const MAX_BODY = 262144;
const fail = () => new Error('The DBA connection was not confirmed. Try again or use another way.');

export function subethaDeviceGrants(topics, { receive = false, readOnly = false, monthlyDollars = 1 } = {}) {
  if (!Array.isArray(topics) || !topics.length || topics.length > 32 ||
      topics.some(topic => typeof topic !== 'string' || !/^@[a-z0-9-]{1,39}\/[A-Za-z0-9_-]{1,64}$/.test(topic)) ||
      !Number.isFinite(monthlyDollars) || monthlyDollars < 0 || monthlyDollars > 10) throw new Error('Invalid device permissions or spending limit');
  return [{ audience: host('subetha'), actions: receive ? ['subetha:subscribe', 'subetha:notify'] : readOnly ? ['subetha:subscribe'] : ['subetha:publish', 'subetha:subscribe'],
    resources: [...new Set(topics)], limits: { spend_usd_per_month: monthlyDollars } }];
}

/**
 * DBA reuses a saved approval that covers the request, so a short page may run on a wider approval
 * the person already gave this app; DBA and SubEtha enforce its limits. It must still cover every
 * requested action and topic: the person can narrow the grants while approving.
 */
export function coversSubethaRequest(connection, requested) {
  const granted = Array.isArray(connection?.grants) ? connection.grants : [];
  const includes = (have, want) => Array.isArray(have) && want.every(value => have.includes(value));
  return requested.every(want => granted.some(have => includes(have?.actions, want.actions) && includes(have?.resources, want.resources) &&
    Number.isFinite(have.limits?.spend_usd_per_month) && have.limits.spend_usd_per_month >= 0));
}

/** Testable port boundary. No window messages after the exact-origin handshake. */
export function createDbaPort(port, { embedder, audience = host('subetha'), validateConnection = () => true,
  circlePolicyGate, requestTimeout = 10000, onShow = () => {}, onHide = () => {}, onClose = () => {} }) {
  if (!FRAME_AUDIENCES.includes(audience) || requestTimeout < 10000 || requestTimeout > 310000) throw fail();
  if (circlePolicyGate !== undefined && (audience !== host('hashbin') || !/^gate_[A-Za-z0-9]{8,64}$/.test(circlePolicyGate))) throw fail();
  const release = circlePolicyGate ? '1.3' : RELEASE;
  const requests = new Map();
  let closed = false, ready = false, control = null;
  const post = value => { if (closed) throw fail(); port.postMessage(value); };
  const rejectAll = error => {
    for (const entry of requests.values()) entry.finish(error);
    control?.finish(error); control = null;
  };
  const disconnect = () => {
    if (closed) return;
    try { post({ type: 'disconnect' }); } catch { /* Already gone. */ }
    closed = true; rejectAll(new DOMException('DBA disconnected', 'AbortError'));
    port.close(); onClose();
  };
  const pending = (signal, timeout, install) => new Promise((resolve, reject) => {
    let done = false;
    const finish = (error, value) => {
      if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', abort);
      cleanup(); error ? reject(error) : resolve(value);
    };
    const abort = () => finish(signal.reason || new DOMException('DBA stopped', 'AbortError'));
    const timer = setTimeout(() => finish(fail()), timeout);
    let cleanup = () => {};
    cleanup = install(finish);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
  });
  port.onmessage = event => {
    const m = event.data;
    try {
      if (!m || typeof m !== 'object' || Array.isArray(m)) throw fail();
      if (m.type === 'ready') {
        if (ready || m.v !== 1 || m.release !== release || m.embedder !== embedder || !['persistent', 'session'].includes(m.storage)) throw fail();
        ready = true; control?.finish(null, m); return;
      }
      if (!ready) throw fail();
      if (m.type === 'show') {
        // A hidden iframe can measure its first panel at zero; reveal it at the minimum height.
        if (!['consent', 'enroll', 'approve', 'gate', 'confirm_forget'].includes(m.reason) || !Number.isFinite(m.height) || m.height < 0 || m.height > 1600) throw fail();
        onShow(Math.max(200, Math.ceil(m.height))); return;
      }
      if (m.type === 'hide') { onHide(); return; }
      if (m.type === 'status') return;
      if (m.type === 'connected') {
        if (!Array.isArray(m.audiences) || !m.audiences.includes(audience) || !Array.isArray(m.grants) || !Number.isSafeInteger(m.expires_at) || m.expires_at * 1000 <= Date.now() || !validateConnection(m)) throw fail();
        control?.finish(null, { storage: 'DBA', expiresAt: m.expires_at }); return;
      }
      const entry = requests.get(m.id);
      if (m.type === 'error') { (entry || control)?.finish(fail()); return; }
      if (!entry) return; // Ignore a late reply to an aborted request.
      if (m.type === 'head') {
        if (entry.head || !Number.isInteger(m.status) || m.status < 200 || m.status > 599 || !m.headers || Object.keys(m.headers).length > 32) throw fail();
        const headers = new Headers(m.headers);
        if (['authorization', 'dpop', 'dba-confirmation', 'set-cookie'].some(key => headers.has(key))) throw fail();
        if (Number(headers.get('content-length')) > MAX_BODY) throw fail();
        entry.head = { status: m.status, headers }; return;
      }
      if (m.type === 'chunk') {
        if (!entry.head || !(m.bytes instanceof Uint8Array) || m.bytes.length > MAX_BODY || entry.size + m.bytes.length > MAX_BODY) throw fail();
        entry.size += m.bytes.length; entry.parts.push(m.bytes.slice()); return;
      }
      if (m.type === 'end') {
        if (!entry.head) throw fail();
        const bytes = new Uint8Array(entry.size); let offset = 0;
        for (const part of entry.parts) { bytes.set(part, offset); offset += part.length; }
        entry.finish(null, new Response([204, 205, 304].includes(entry.head.status) ? null : bytes, entry.head)); return;
      }
      throw fail();
    } catch { rejectAll(fail()); disconnect(); }
  };
  port.onmessageerror = disconnect;
  port.start?.();
  return Object.freeze({
    disconnect,
    ready({ signal } = {}) {
      if (ready) return Promise.resolve();
      if (control || closed) return Promise.reject(fail());
      return pending(signal, 15000, finish => {
        control = { finish }; post({ type: 'hello' }); return () => { control = null; };
      });
    },
    connect(grants, { signal } = {}) {
      if (!ready || control || closed) return Promise.reject(fail());
      return pending(signal, 300000, finish => {
        control = { finish }; post({ type: 'connect', grants }); return () => { control = null; };
      });
    },
    request(url, options) {
      const u = new URL(url), headers = new Headers(options.headers);
      const policy = circlePolicyGate && url === `${ORIGIN}/api/v1/circles/${circlePolicyGate}/policy` && options.method === 'GET' &&
        options.body === undefined && [...headers].every(([k, v]) => k === 'accept' && v === 'application/json');
      if (!ready || closed || !(u.origin === `https://${audience}` || policy) || u.username || u.password || u.hash ||
          !['GET', 'POST', 'DELETE'].includes(options.method) || requests.size >= 8 ||
          [...headers.keys()].some(key => !['accept', 'content-type', 'idempotency-key', 'x-dry-run'].includes(key)) ||
          options.body !== undefined && (typeof options.body !== 'string' || new TextEncoder().encode(options.body).length > 16384)) return Promise.reject(fail());
      const id = crypto.randomUUID();
      return pending(options.signal, requestTimeout, finish => {
        requests.set(id, { finish, parts: [], size: 0, head: null });
        post({ type: 'request', id, method: options.method, url: u.href, headers: Object.fromEntries(headers), ...(options.body === undefined ? {} : { body: options.body }) });
        return () => { requests.delete(id); if (!closed) post({ type: 'abort', id }); };
      });
    },
  });
}

/** Only call after the online disclosure and an explicit sign-in gesture. */
export async function openDbaFrame(container, grants, { signal, ...profile }) {
  signal.throwIfAborted();
  const iframe = document.getElementById('dba-frame-template').content.firstElementChild.cloneNode(true);
  iframe.hidden = true;
  const channel = new MessageChannel();
  const client = createDbaPort(channel.port1, { ...profile, embedder: location.origin,
    onShow: height => { iframe.hidden = false; iframe.height = String(height); iframe.scrollIntoView({ block: 'nearest' }); }, onHide: () => { iframe.hidden = true; },
    onClose: () => { iframe.remove(); signal.removeEventListener('abort', abort); },
  });
  iframe.src = `${ORIGIN}/frame/v${profile.circlePolicyGate ? '1.3' : RELEASE}/`;
  const abort = () => client.disconnect();
  signal.addEventListener('abort', abort, { once: true });
  iframe.addEventListener('load', () => {
    if (!iframe.isConnected) return;
    iframe.contentWindow.postMessage({ dba: 'frame', v: 1 }, ORIGIN, [channel.port2]);
  }, { once: true });
  container.append(iframe);
  try { await client.ready({ signal }); await client.connect(grants, { signal }); return client; }
  catch (error) { client.disconnect(); throw error; }
}
