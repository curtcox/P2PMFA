/** Bound practice or authenticated encrypted-file operations; never arbitrary plaintext. */
import { practiceApproval, verifiesPracticeApproval, requirePracticeIntent, createHashbinPractice } from './hashbin-practice.js';
import { validLinkCid } from '../core/link-check.js';
import { boundedText } from './http.js';
import { SERVICES, audience as host } from '../services.js';
import { FEATURES } from '../disclosures.js';
import { sharing } from '../sharing.js';
import { requireEvidenceIntent } from '../evidence-publication.js';
import { readEvidencePublication } from './evidence-readback.js';

const accountId = value => typeof value === 'string' && /^[A-Za-z0-9:_-]{1,128}$/.test(value);
export function operationDescriptor(intent) {
  if (intent?.operationVersion !== 1 || !validLinkCid(intent.cid) ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(intent.id)) throw new Error('Prepare this practice again before connecting.');
  return { version: 1, id: intent.id, cid: intent.cid, retention_months: 1, max_cost_cents: 1, content_type: 'text/plain' };
}
export function operationResource(intent) {
  const d = operationDescriptor(intent);
  return `/api/content/${d.cid}/operations/${d.id}?retention_months=1&max_cost_cents=1&content_type=text%2Fplain`;
}
export function operationUrl(intent) {
  const resource = operationResource(intent);
  if (intent.accountId !== undefined && !accountId(intent.accountId)) throw new Error('The original HashBin account is unavailable.');
  return `${SERVICES.hashbin}${resource}${intent.accountId ? `&expected_account=${encodeURIComponent(intent.accountId)}` : ''}`;
}
export function operationGrants(intent) {
  const resources = [operationResource(intent)], limits = { spend_usd_per_month: 0.01 };
  return [{ audience: host('hashbin'), actions: ['hashbin:content:write'], resources, limits: { ...limits, uses: { count: 1, per: 'total' } } },
    { audience: host('hashbin'), actions: ['hashbin:uploads:read'], resources: [...resources], limits: { ...limits,
      ...(intent.purpose === 'evidence' ? { uses: { count: 6, per: 'total' } } : {}) } }];
}
export function operationApproval(intent) {
  return operationGrants(intent).map(({ audience: _audience, ...grant }, i) => i === 0
    ? { ...grant, require: practiceApproval(intent.gate, intent.cid)[0].require } : grant);
}
export function verifiesOperationApproval(connection, intent) {
  if (!Array.isArray(connection?.grants) || connection.grants.length !== 2) return false;
  const [write, read] = connection.grants, resource = [operationResource(intent)], cap = read?.limits?.spend_usd_per_month;
  if (intent.purpose === 'evidence' && (Object.keys(read || {}).sort().join(',') !== 'actions,limits,resources' ||
      Object.keys(read.limits || {}).sort().join(',') !== 'spend_usd_per_month,uses' ||
      Object.keys(read.limits.uses || {}).sort().join(',') !== 'count,per' || read.limits.uses.per !== 'total' ||
      !Number.isSafeInteger(read.limits.uses.count) || read.limits.uses.count < 1 || read.limits.uses.count > 6)) return false;
  return JSON.stringify(write?.resources) === JSON.stringify(resource) &&
    verifiesPracticeApproval({ ...connection, grants: [{ ...write, resources: [intent.cid] }] }, intent.gate, intent.cid) &&
    JSON.stringify(read?.actions) === '["hashbin:uploads:read"]' && JSON.stringify(read?.resources) === JSON.stringify(resource) &&
    Number.isFinite(cap) && cap >= 0 && cap <= 0.01 && !read.require;
}

/** A service receipt is accepted only for this pinned account and every original operation field. */
export function verifyOperationReceipt(value, intent) {
  if (!value || !accountId(value.account_id) || intent.accountId !== undefined && value.account_id !== intent.accountId) throw new Error('The HashBin account changed. Use the original account.');
  const row = value.operation, expected = operationDescriptor(intent);
  if (row === null) return { accountId: value.account_id, operation: null };
  if (!row || Array.isArray(row) || Object.keys(row).sort().join(',') !== 'cid,content_type,id,max_cost_cents,receipt,retention_months,state,version' ||
      Object.entries(expected).some(([key, field]) => row[key] !== field) || !['unconfirmed', 'stored'].includes(row.state)) throw new Error('The saved operation did not match this practice.');
  if (row.state === 'unconfirmed') {
    if (row.receipt !== null) throw new Error('The saved operation receipt was not confirmed.');
  } else {
    const r = row.receipt;
    if (!r || Array.isArray(r) || Object.keys(r).sort().join(',') !== 'cid,cost_cents,expires_at,size_bytes' ||
        r.cid !== intent.cid || r.size_bytes !== new TextEncoder().encode(intent.body).length ||
        !Number.isSafeInteger(r.cost_cents) || r.cost_cents < 0 || r.cost_cents > 1 ||
        typeof r.expires_at !== 'string' || !Number.isFinite(Date.parse(r.expires_at))) throw new Error('The saved operation receipt did not match this practice.');
  }
  return { accountId: value.account_id, operation: { ...expected, state: row.state, receipt: row.receipt && {
    cid: row.receipt.cid, size_bytes: row.receipt.size_bytes, cost_cents: row.receipt.cost_cents, expires_at: row.receipt.expires_at
  } } };
}

export function createHashbinOperation({ request, publicTransport, controls = sharing, purpose = 'practice' }) {
  if (!['practice', 'evidence'].includes(purpose)) throw new Error('Unsupported publishing purpose');
  const validate = purpose === 'evidence' ? requireEvidenceIntent : requirePracticeIntent;
  const feature = purpose === 'evidence' ? FEATURES.evidencePublish : FEATURES.practicePublish;
  const legacy = createHashbinPractice({ request, publicTransport, controls });
  const run = (signal, work) => {
    if (!signal || signal.aborted) throw new DOMException('Practice stopped', 'AbortError');
    return controls.run(feature, async ({ signal: consent }) => {
      const combined = AbortSignal.any([signal, consent, AbortSignal.timeout(310000)]);
      combined.throwIfAborted(); const result = await work(combined); combined.throwIfAborted(); return result;
    });
  };
  const operationRequest = async (intent, method, signal) => {
    signal = AbortSignal.any([signal, AbortSignal.timeout(method === 'POST' ? 310000 : 10000)]);
    signal.throwIfAborted();
    const url = operationUrl(intent), response = await request(url, { method, signal, credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json', ...(method === 'POST' ? { 'Content-Type': 'text/plain' } : {}) }, ...(method === 'POST' ? { body: intent.body } : {}) });
    if (signal.aborted || response.status !== (method === 'POST' ? 201 : 200) || response.redirected || response.url && response.url !== url ||
        response.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      await response.body?.cancel(); signal.throwIfAborted(); throw new Error('The saved publishing operation was not confirmed. Do not publish again.');
    }
    let value;
    try { value = JSON.parse(await boundedText(response, signal)); }
    catch { throw new Error('Invalid publishing operation reply'); }
    signal.throwIfAborted(); return verifyOperationReceipt(value, intent);
  };
  const confirm = async (intent, proof, signal) => {
    if (proof.operation?.state !== 'stored') return { outcome: 'unknown', cid: intent.cid };
    const bytes = purpose === 'evidence' ? await readEvidencePublication(intent, signal, publicTransport) : await legacy.reconcile(intent, { signal });
    return { ...bytes, ...(bytes.outcome === 'stored' ? { costCents: proof.operation.receipt.cost_cents, operationReceipt: proof } : {}) };
  };
  return Object.freeze({
    async inspect(intent, { signal }) {
      intent = { ...intent }; await validate(intent);
      return run(signal, combined => operationRequest(intent, 'GET', combined));
    },
    async publish(intent, { signal, beforeDispatch = async () => {} }) {
      intent = { ...intent }; await validate(intent);
      if (!accountId(intent.accountId)) throw new Error('Connect and save the HashBin account before publishing.');
      return run(signal, async combined => {
        const before = await operationRequest(intent, 'GET', combined);
        if (before.operation !== null) return confirm(intent, before, combined);
        await beforeDispatch(combined);
        combined.throwIfAborted();
        const accepted = await operationRequest(intent, 'POST', combined);
        const read = await operationRequest(intent, 'GET', combined);
        if (JSON.stringify(accepted) !== JSON.stringify(read)) throw new Error('The independent operation receipt did not match.');
        return confirm(intent, read, combined);
      });
    },
    async reconcile(intent, { signal }) {
      intent = { ...intent }; await validate(intent);
      if (intent.operationVersion !== 1) return legacy.reconcile(intent, { signal });
      if (!accountId(intent.accountId)) throw new Error('The original HashBin account is unavailable. Do not publish again.');
      return run(signal, async combined => confirm(intent, await operationRequest(intent, 'GET', combined), combined));
    },
  });
}
