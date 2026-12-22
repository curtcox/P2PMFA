/** Exact public setup metadata and bounded binding permissions; no secrets or roster. */
import { boundedText } from './http.js';
import { SERVICES, audience as host } from '../services.js';
import { FEATURES } from '../disclosures.js';
import { sharing } from '../sharing.js';
import { circlePolicyGrant } from './circle-policy.js';

export const FEATURE = FEATURES.accountCircle;
export const ORIGIN = SERVICES.hashbin;
const AUDIENCE = host('hashbin');
const fail = () => new Error('This exact account circle was not confirmed. Keep protection in place and review the original accounts.');
export const keys = (value, fields) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join(',') === fields.split(',').sort().join(',');
const id = value => typeof value === 'string' && /^[A-Za-z0-9:_-]{1,128}$/.test(value);
const integer = (n, min = 0) => Number.isSafeInteger(n) && n >= min;
const scopes = value => JSON.stringify(value) === '["content:write","content:extend"]';
const loopback = value => ['localhost', '127.0.0.1', '[::1]'].includes(value);
export function verifySetup(value, { allowLocal = false } = {}) {
  if (!keys(value, 'version,service,binding,gate,account_id,dba_account,issuer,price_microdollars,scopes') || value.version !== 1 || value.service !== AUDIENCE ||
      typeof value.binding !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value.binding) ||
      !/^gate_[A-Za-z0-9]{8,64}$/.test(value.gate) || !id(value.account_id) || !id(value.dba_account) ||
      !integer(value.price_microdollars) || value.price_microdollars > 10000 || !scopes(value.scopes)) throw fail();
  let issuer; try { issuer = new URL(value.issuer); } catch { throw fail(); }
  if (issuer.origin !== value.issuer || issuer.username || issuer.password ||
      !(value.issuer === SERVICES.dba || allowLocal && issuer.protocol === 'http:' && loopback(issuer.hostname))) throw fail();
  return Object.freeze({ version: 1, service: value.service, binding: value.binding, gate: value.gate, account_id: value.account_id, dba_account: value.dba_account, issuer: value.issuer, price_microdollars: value.price_microdollars, scopes: Object.freeze([...value.scopes]) });
}
export const bindingResource = row => `service-circle:${row.binding}:${row.gate}:${row.account_id}`;
export function bindingGrants(row, mode) {
  if (!['setup', 'review', 'check'].includes(mode)) throw fail();
  // The immutable frame reuses covering credentials. Distinct bounded read allowances
  // require fresh exact approval when changing flows, including setup -> read-only.
  const reads = { setup: 6, review: 20, check: 2 }[mode];
  const grant = action => ({ audience: AUDIENCE, actions: [`hashbin:circle:${action}`], resources: [bindingResource(row)],
    limits: { uses: { count: action === 'read' ? reads : 1, per: 'total' }, spend_usd_per_month: 0.01 } });
  return [grant('read'), ...(mode === 'setup' ? [grant('manage'), circlePolicyGrant(row.gate)] : mode === 'check' ? [grant('check')] : [])];
}
export function verifiesBindingConnection(connection, row, mode) {
  const requested = bindingGrants(row, mode);
  return JSON.stringify(connection?.audiences) === JSON.stringify([...new Set(requested.map(g => g.audience))]) &&
    Array.isArray(connection.grants) && connection.grants.length === requested.length && requested.every((want, i) => {
      const got = connection.grants[i];
      return keys(got, 'actions,resources,limits') && JSON.stringify(got.actions) === JSON.stringify(want.actions) &&
        JSON.stringify(got.resources) === JSON.stringify(want.resources) && keys(got.limits, Object.keys(want.limits).join(',')) &&
        Object.entries(want.limits).every(([k, cap]) => k === 'uses' ? keys(got.limits.uses, 'count,per') && got.limits.uses.per === 'total' && integer(got.limits.uses.count, 1) && got.limits.uses.count <= cap.count : Number.isFinite(got.limits[k]) && got.limits[k] >= 0 && got.limits[k] <= cap);
    });
}
function descriptor(value, row) {
  if (!value || value.version !== 1 || value.id !== row.binding || value.account !== row.dba_account || value.issuer !== row.issuer ||
      value.gate !== row.gate || value.service_account !== row.account_id || value.price_microdollars !== row.price_microdollars || !scopes(value.scopes)) throw fail();
}
export function verifySaved(value, row, previous = null, now = Date.now()) {
  if (!keys(value, 'version,account_id,local,resource,binding,draft') || value.version !== 1 || value.account_id !== row.account_id ||
      value.local !== true || value.resource !== bindingResource(row) || !value.binding && !value.draft) throw fail();
  if (value.draft) { if (!keys(value.draft, 'version,id,account,issuer,gate,service_account,scopes,price_microdollars')) throw fail(); descriptor(value.draft, row); }
  const b = value.binding;
  if (b) {
    if (!keys(b, 'version,id,account,issuer,gate,service_account,scopes,price_microdollars,state,created_at,provider_created_at,checked_at,released_at')) throw fail();
    descriptor(b, row);
    if (!['pending', 'active', 'released'].includes(b.state) || !integer(b.created_at, 1) || b.created_at > now + 30000 ||
        (b.state === 'pending' ? b.provider_created_at !== null || b.checked_at !== null || b.released_at !== null :
          !integer(b.provider_created_at, 1) || !integer(b.checked_at, b.provider_created_at) || b.checked_at > now + 30000 ||
          (b.state === 'active' ? b.released_at !== null : !integer(b.released_at, b.provider_created_at) || b.released_at > b.checked_at))) throw fail();
  }
  if (previous && (!b || b.created_at !== previous.created_at || previous.provider_created_at !== null && b.provider_created_at !== previous.provider_created_at ||
      previous.checked_at !== null && (b.checked_at === null || b.checked_at < previous.checked_at) || previous.state === 'active' && b.state === 'pending' ||
      previous.state === 'released' && (b.state !== 'released' || b.released_at !== previous.released_at))) throw fail();
  return structuredClone(value);
}
export function verifyRelease(value, row, saved, started, now = Date.now()) {
  const p = value?.provider, b = p?.binding, r = p?.release;
  const view = value && (({ provider: _p, ...rest }) => rest)(value);
  verifySaved(view, row, saved, now);
  if (!keys(p, 'account,binding,checked_at,release') || p.account !== row.dba_account || !integer(p.checked_at, 1) ||
      now < started || now - started > 10000 || p.checked_at < started - 30000 || p.checked_at > now + 30000 || p.checked_at < (saved?.checked_at || 0) ||
      !keys(b, 'id,gate,audience,service_account,state,created_at,released_at') || b.id !== row.binding || b.gate !== row.gate || b.audience !== AUDIENCE || b.service_account !== row.account_id ||
      !integer(b.created_at, 1) || b.created_at > p.checked_at || saved?.provider_created_at != null && b.created_at !== saved.provider_created_at ||
      !['active', 'released'].includes(b.state) || (b.state === 'active' ? b.released_at !== null : !integer(b.released_at, b.created_at) || b.released_at > p.checked_at) ||
      saved?.state === 'released' && (b.state !== 'released' || b.released_at !== saved.released_at)) throw fail();
  if (r !== null && (!keys(r, 'id,kind,status,requested_at,announced_at,effective_at,delivery_failed') || !id(r.id) || b.state !== 'active' ||
      !['detach-service', 'delete-circle'].includes(r.kind) || !['announcing', 'waiting'].includes(r.status) || typeof r.delivery_failed !== 'boolean' ||
      !integer(r.requested_at, 1) || r.requested_at > p.checked_at || (r.status === 'announcing' ? r.announced_at !== null || r.effective_at !== null :
        !integer(r.announced_at, r.requested_at) || r.announced_at > p.checked_at || !integer(r.effective_at, r.announced_at + 86400000)))) throw fail();
  return structuredClone(p);
}
export function createAccountCircle({ request, controls = sharing }) {
  return Object.freeze({ async call(row, action, { signal, previous = null, beforeDispatch = async () => {} } = {}) {
    row = structuredClone(row); previous = previous && structuredClone(previous);
    if (!signal || !['saved', 'review', 'activate', 'check'].includes(action)) throw fail();
    const write = ['activate', 'check'].includes(action);
    const path = action === 'activate' ? '/api/account/circle/activate' : `/api/account/circle/${row.binding}${action === 'saved' ? '' : `/${action}`}?expected_account=${encodeURIComponent(row.account_id)}`;
    const body = action === 'activate' ? { binding: row.binding, expected_account: row.account_id, consent: true, max_cost_microdollars: row.price_microdollars } :
      action === 'check' ? { binding: row.binding, expected_account: row.account_id } : undefined;
    const bytes = body && JSON.stringify(body);
    return controls.run(FEATURE, async ({ signal: consent }) => {
      const combined = AbortSignal.any([signal, consent, AbortSignal.timeout(action === 'activate' ? 310000 : 10000)]), started = Date.now(), url = ORIGIN + path;
      combined.throwIfAborted(); if (write) await beforeDispatch(combined); combined.throwIfAborted();
      const response = await request(url, { method: write ? 'POST' : 'GET', headers: { Accept: 'application/json', ...(write ? { 'Content-Type': 'application/json' } : {}) },
        ...(write ? { body: bytes } : {}), signal: combined, credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer' });
      combined.throwIfAborted();
      if (response.status !== 200 || response.redirected || response.url && response.url !== url || response.headers.get('content-type')?.split(';')[0].trim() !== 'application/json' ||
          response.headers.get('cache-control') !== 'no-store') { await response.body?.cancel(); throw fail(); }
      const value = JSON.parse(await boundedText(response, combined)); combined.throwIfAborted();
      if (action === 'review') return { view: verifySaved((({ provider: _p, ...v }) => v)(value), row, previous), provider: verifyRelease(value, row, previous, started) };
      if (action === 'activate') {
        if (!keys(value, 'account_id,binding,draft,resource')) throw fail();
        const view = verifySaved({ ...value, version: 1, local: true }, row, previous);
        if (view.binding?.state !== 'active' || view.binding.checked_at < started - 30000) throw fail(); return { view };
      }
      const view = verifySaved(value, row, previous);
      if (action === 'check' && (!view.binding || view.binding.state === 'pending' || view.binding.checked_at < started - 30000)) throw fail();
      return { view };
    });
  } });
}
