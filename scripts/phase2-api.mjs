import assert from 'node:assert/strict';

/** Status failures name the operation, never dump a credential-bearing response. */
export function localApi(sites) {
  for (const origin of Object.values(sites)) {
    const url = new URL(origin);
    assert.equal(url.protocol, 'http:'); assert.equal(url.hostname, 'localhost');
    assert.equal(url.origin, origin);
  }
  return async (site, path, { method = 'GET', body, auth = 'LocalDev phase2-owner', id, expected = 200 } = {}) => {
    assert(Object.hasOwn(sites, site)); assert(path.startsWith('/') && !path.startsWith('//'));
    const response = await fetch(`${sites[site]}${path}`, {
      method, headers: { Authorization: auth, 'Content-Type': 'application/json', ...(id ? { 'Idempotency-Key': id } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }), redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    const value = await response.json();
    assert.equal(response.status, expected, `${site} ${method} ${path}: ${response.status} (${value.code || value.error || 'unexpected status'})`);
    return value;
  };
}

/** Cronly allows one account 120 requests a minute, so its state is read more slowly. */
export const CRONLY_POLL_MS = 2000;

/** Poll actual service state; a timeout cannot be reported as successful delivery. */
export async function until(read, accept, label, timeout = 30000, every = 500) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await read();
    if (accept(value)) return value;
    await new Promise(resolve => setTimeout(resolve, every));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

/** Link through real authorization-code/PKCE OIDC, preserving each fixed local origin. */
export async function linkLocal(api, sites, site, prefix, auth, ownerAuth) {
  const started = await api(site, `${prefix}/start`, { method: 'POST', body: {}, auth });
  const url = new URL(started.url); assert.equal(url.origin, sites.dba);
  const approved = await api('dba', '/oauth/authorize', { method: 'POST', body: { ...Object.fromEntries(url.searchParams), approve: true }, auth: ownerAuth });
  const redirect = new URL(approved.redirect); assert.equal(redirect.origin, sites[site]);
  assert(redirect.searchParams.has('code'));
  await api(site, `${prefix}/finish`, { method: 'POST', body: Object.fromEntries(redirect.searchParams), auth });
}
