/** Local routing for the actual pinned DBA frame, approval page and signed browser requests. */
import assert from 'node:assert/strict';

export const DBA_ORIGIN = 'https://devicebasedauth.org';

export function fromDbaFrame(request) {
  const url = new URL(request.frame().url());
  return url.origin === DBA_ORIGIN && /^\/frame\/v1\.[23]\//.test(url.pathname);
}

export async function routeDbaBrowser(route, sites) {
  const request = route.request(), url = new URL(request.url());
  if (![DBA_ORIGIN, sites.dba].includes(url.origin)) return false;
  const local = new URL(sites.dba);
  assert(local.protocol === 'http:' && local.hostname === 'localhost' && local.origin === sites.dba);
  // The disposable local ingress preserves the canonical URL signed by the real
  // frame. Neither the DPoP proof nor any API/frame response body is rewritten.
  const response = await route.fetch({ url: `${local.origin}${url.pathname}${url.search}`,
    headers: { ...request.headers(), ...(url.origin === DBA_ORIGIN ? { 'X-P2PMFA-Browser-Origin': DBA_ORIGIN } : {}) }, maxRedirects: 0, maxRetries: 0, timeout: 15000 });
  const headers = { ...response.headers(), 'access-control-allow-origin': request.headers().origin || DBA_ORIGIN };
  if (url.origin === DBA_ORIGIN && /^\/frame\/v1\.[23]\/(?:index\.html)?$/.test(url.pathname)) {
    // The local issuer returns a loopback approval/poll URL. Permit that exact origin
    // in this harness only; production CSP and every response body stay unchanged.
    headers['content-security-policy'] = headers['content-security-policy'].replace("connect-src 'self'", `connect-src 'self' ${local.origin}`);
  }
  await route.fulfill({ response, headers });
  return true;
}
