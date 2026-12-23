/** Device sign-in through DBA's frame, release 1.6. Keys, credentials and DPoP proofs stay on DBA's origin. */
import { SERVICES, FRAME_AUDIENCES, audience as host } from '../services.js';
import { createDbaFrame, FRAME_VERSION } from '../../vendor/fragment-kit/src/connect/dba.js';
import { failed } from '../problem-log.js';
import { readResponse } from '../../vendor/fragment-kit/src/core/bytes.js';

const ORIGIN = SERVICES.dba;
const RELEASE = '1.6';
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

/** Names the configured services for the kit, which otherwise assumes the public ones. */
const SITES = Object.fromEntries(['subetha', 'hashbin', 'cronly'].map(name => [name, { origin: SERVICES[name], audience: host(name) }]));

/**
 * This app's limits around Fragment Kit's strict DBA frame client, which pins the release, drops the
 * connection on any message outside the protocol and refuses credential headers. Here: one audience,
 * the caller's own check of the approval, and only the requests this app makes.
 * `attach()` returns the kit's frame attachment: `{ port, show, hide, remove }`.
 */
export function createDbaClient(attach, { embedder, audience = host('subetha'), validateConnection = () => true, circlePolicyGate, requestTimeout = 10000 }) {
  if (!FRAME_AUDIENCES.includes(audience) || requestTimeout < 10000 || requestTimeout > 310000) throw fail();
  if (circlePolicyGate !== undefined && (audience !== host('hashbin') || !/^gate_[A-Za-z0-9]{8,64}$/.test(circlePolicyGate))) throw fail();
  let attached = null, closed = false, connecting = false, pending = 0;
  const frame = createDbaFrame({ frameUrl: `${ORIGIN}/frame/v${RELEASE}/`, sites: SITES, location: { origin: embedder }, release: RELEASE, strict: true, maxResponse: MAX_BODY,
    attach: async () => (attached = attach()),
    validateConnection: message => message.audiences.includes(audience) && Boolean(validateConnection(message)) });
  const disconnect = () => {
    if (closed) return;
    closed = true; frame.disconnect(); frame.destroy();
    attached?.remove();
  };
  /** The kit's errors name its own causes; this app shows one plain message, and a stop stays a stop. */
  const settle = async (work, signal, timeout) => {
    const limit = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(timeout)]);
    let stop;
    const stopped = new Promise((_, reject) => { stop = () => reject(limit.reason); limit.addEventListener('abort', stop, { once: true }); });
    try { limit.throwIfAborted(); return await Promise.race([work(limit), stopped]); }
    catch (error) {
      if (signal?.aborted) throw signal.reason;
      if (!closed) failed('a DBA request', error, { unexpected: globalThis.navigator?.onLine !== false });
      throw closed ? new DOMException('DBA disconnected', 'AbortError') : fail();
    } finally { limit.removeEventListener('abort', stop); }
  };
  return Object.freeze({
    disconnect,
    async connect(grants, { signal } = {}) {
      if (connecting || closed) throw fail();
      connecting = true;
      try { await settle(() => frame.connect(grants), signal, 300000); } finally { connecting = false; }
    },
    async request(url, options) {
      const u = new URL(url), headers = new Headers(options.headers);
      const policy = circlePolicyGate && url === `${ORIGIN}/api/v1/circles/${circlePolicyGate}/policy` && options.method === 'GET' &&
        options.body === undefined && [...headers].every(([k, v]) => k === 'accept' && v === 'application/json');
      if (closed || !(u.origin === `https://${audience}` || policy) || u.username || u.password || u.hash ||
          !['GET', 'POST', 'DELETE'].includes(options.method) || pending >= 8 ||
          [...headers.keys()].some(key => !['accept', 'content-type', 'idempotency-key', 'x-dry-run'].includes(key)) ||
          options.body !== undefined && (typeof options.body !== 'string' || new TextEncoder().encode(options.body).length > 16384)) throw fail();
      pending++;
      try {
        return await settle(async signal => {
          const reply = await frame.request({ method: options.method, url: u.href, headers: Object.fromEntries(headers), body: options.body, signal });
          const bytes = await readResponse(reply, MAX_BODY);
          return new Response([204, 205, 304].includes(reply.status) ? null : bytes, { status: reply.status, headers: reply.headers });
        }, options.signal, requestTimeout);
      } finally { pending--; }
    },
  });
}

/** Only call after the online disclosure and an explicit sign-in gesture. */
export async function openDbaFrame(container, grants, { signal, ...profile }) {
  signal.throwIfAborted();
  const client = createDbaClient(() => {
    const iframe = document.getElementById('dba-frame-template').content.firstElementChild.cloneNode(true);
    const channel = new MessageChannel();
    iframe.hidden = true;
    iframe.src = `${ORIGIN}/frame/v${RELEASE}/`;
    iframe.addEventListener('load', () => {
      if (!iframe.isConnected) return;
      iframe.contentWindow.postMessage({ dba: 'frame', v: FRAME_VERSION }, ORIGIN, [channel.port2]);
    }, { once: true });
    container.append(iframe);
    return { port: channel.port1, hide() { iframe.hidden = true; }, remove() { iframe.remove(); },
      // A hidden iframe can measure its first panel at zero; reveal it at the minimum height.
      show(height) { iframe.hidden = false; iframe.height = String(Math.max(200, Math.ceil(height))); iframe.scrollIntoView({ block: 'nearest' }); } };
  }, { ...profile, embedder: location.origin });
  signal.addEventListener('abort', client.disconnect, { once: true });
  try { await client.connect(grants, { signal }); return client; }
  catch (error) { client.disconnect(); throw error; }
}
