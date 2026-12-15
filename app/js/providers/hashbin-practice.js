/** Invented, public practice bytes only. No notes, credentials or approval shortcuts. */
import { toBase64Url, utf8 } from '../core/bytes.js';
import { boundedBytes, boundedText } from './http.js';
import { SERVICES, audience as host, audiences } from '../services.js';
import { sharing } from '../sharing.js';

const validCid = cid => typeof cid === 'string' && /^[A-Za-z0-9_-]{94}$/.test(cid);
export function practiceUpload(cid) {
  if (!validCid(cid)) throw new Error('Prepare the exact practice bytes first.');
  return `${SERVICES.hashbin}/api/content/${cid}/upload?retention_months=1&max_cost_cents=1`;
}
export function practiceGrants(cid) {
  practiceUpload(cid);
  return [{ audience: host('hashbin'), actions: ['hashbin:content:write'], resources: [cid],
    limits: { spend_usd_per_month: 0.01, uses: { count: 1, per: 'total' } } }];
}
const validGate = gate => typeof gate === 'string' && /^gate_[A-Za-z0-9]{8,64}$/.test(gate);
export function practiceApproval(gate, cid) {
  if (!validGate(gate)) throw new Error('Enter the circle gate ID from your DBA dashboard.');
  const { audience: _audience, ...grant } = practiceGrants(cid)[0];
  return [{ ...grant, require: { gates: [{ any: [gate], timeout_s: 240, min_wait_s: 15, on_timeout: 'deny' }], gates_reuse_s: 0 } }];
}
export function verifiesPracticeApproval(connection, gate, cid) {
  if (!validGate(gate) || !validCid(cid) || JSON.stringify(connection.audiences) !== audiences('hashbin') || connection.grants?.length !== 1) return false;
  const g = connection.grants[0], cap = g.limits?.spend_usd_per_month, entries = g.require?.gates;
  return JSON.stringify(g.actions) === '["hashbin:content:write"]' && JSON.stringify(g.resources) === JSON.stringify([cid]) &&
    Number.isFinite(cap) && cap >= 0 && cap <= 0.01 && g.limits?.uses?.count === 1 && g.limits.uses.per === 'total' &&
    !g.require?.step_up && (g.require?.gates_reuse_s === undefined || g.require.gates_reuse_s === 0) && entries?.length === 1 &&
    JSON.stringify(entries[0].any) === JSON.stringify([gate]) && entries[0].on_timeout === 'deny' &&
    Number.isSafeInteger(entries[0].min_wait_s) && entries[0].min_wait_s >= 15 &&
    Number.isSafeInteger(entries[0].timeout_s) && entries[0].timeout_s <= 240 && entries[0].timeout_s > entries[0].min_wait_s;
}

export async function practiceCid(body) {
  const bytes = utf8(body), size = new Uint8Array(6);
  if (bytes.length < 65 || bytes.length > 1024) throw new Error('Invalid practice bytes');
  new DataView(size.buffer).setUint32(2, bytes.length, false);
  return toBase64Url(size) + toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-512', bytes)));
}
export async function newPracticeIntent(gate, revision) {
  if (!validGate(gate)) throw new Error('Enter the circle gate ID from your DBA dashboard.');
  const id = crypto.randomUUID();
  const body = `P2PMFA PRACTICE ONLY\nInvented approval and wait exercise. No private notes, money transfer or request for help.\nPractice ID: ${id}\n`;
  return { id, gate, revision, body, cid: await practiceCid(body), created: Date.now(), state: 'prepared' };
}
export async function requirePracticeIntent(intent) {
  if (!intent || intent.cid !== await practiceCid(intent.body) || !validGate(intent.gate) ||
      intent.body !== `P2PMFA PRACTICE ONLY\nInvented approval and wait exercise. No private notes, money transfer or request for help.\nPractice ID: ${intent.id}\n` ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(intent.id)) throw new Error('The practice bytes changed. Prepare a new practice.');
}

async function jsonReply(response, signal) {
  if (response.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    await response.body?.cancel(); throw new Error('Invalid practice reply');
  }
  const text = await boundedText(response, signal);
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch { throw new Error('Invalid practice reply'); }
}

export function createHashbinPractice({ request, publicTransport = (url, options) => fetch(url, options), controls = sharing }) {
  const run = (signal, work, timeout = 10000) => {
    if (!signal || signal.aborted) throw new DOMException('Practice stopped', 'AbortError');
    return controls.run('practice-publish', async ({ signal: consent }) => {
      const combined = AbortSignal.any([signal, consent, AbortSignal.timeout(timeout)]);
      combined.throwIfAborted();
      const result = await work(combined);
      combined.throwIfAborted();
      return result;
    });
  };
  const read = async (url, signal, byteLimit) => {
    signal.throwIfAborted();
    const response = await publicTransport(url, { method: 'GET', signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (signal.aborted) { await response.body?.cancel(); signal.throwIfAborted(); }
    if (response.redirected || response.url && response.url !== url) { await response.body?.cancel(); throw new Error('Unexpected practice readback destination'); }
    if (response.status === 404) { await response.body?.cancel(); return null; }
    if (response.status !== 200) { await response.body?.cancel(); throw new Error('Practice readback was not confirmed'); }
    return byteLimit === undefined ? jsonReply(response, signal) : boundedBytes(response, signal, byteLimit);
  };
  const verify = async (intent, signal) => {
    const meta = await read(`${SERVICES.hashbin}/api/content/${intent.cid}`, signal);
    if (meta === null) return { outcome: 'unknown', cid: intent.cid };
    const expected = utf8(intent.body);
    if (meta.hash_256t !== intent.cid || meta.size_bytes !== expected.length) throw new Error('Practice metadata did not match');
    const bytes = await read(`${SERVICES.content}/${intent.cid}`, signal, expected.length);
    if (!bytes || bytes.length !== expected.length || bytes.some((byte, i) => byte !== expected[i])) throw new Error('Practice bytes were not independently confirmed');
    return { outcome: 'stored', cid: intent.cid, url: `${SERVICES.content}/${intent.cid}` };
  };
  return Object.freeze({
    async publish(intent, { signal }) {
      intent = { ...intent }; // Validate and dispatch the same immutable primitive fields.
      await requirePracticeIntent(intent);
      return run(signal, async combined => {
        const upload = practiceUpload(intent.cid);
        const response = await request(upload, { method: 'POST', headers: { 'Content-Type': 'text/plain', Accept: 'application/json' }, body: intent.body,
          signal: combined, redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
        if (response.status !== 201 || response.redirected || response.url && response.url !== upload) { await response.body?.cancel(); throw new Error('Practice publishing was not confirmed. Check saved bytes; do not publish again.'); }
        const receipt = await jsonReply(response, combined);
        if (receipt.cid !== intent.cid || receipt.size_bytes !== utf8(intent.body).length || !Number.isSafeInteger(receipt.cost_cents) || receipt.cost_cents < 0 || receipt.cost_cents > 1) throw new Error('Practice receipt did not match');
        const stored = await verify(intent, combined);
        if (stored.outcome !== 'stored') throw new Error('Practice readback is unconfirmed');
        return { ...stored, costCents: receipt.cost_cents };
      }, 310000);
    },
    async reconcile(intent, { signal }) { intent = { ...intent }; await requirePracticeIntent(intent); return run(signal, combined => verify(intent, combined)); },
  });
}
