/** Local routing for the actual pinned DBA frame, approval page and signed browser requests. */
import { SERVICES } from '../app/js/services.js';
import { forwardLocal } from './phase2-forward.mjs';

export const DBA_ORIGIN = SERVICES.dba;

export function fromDbaFrame(request) {
  const url = new URL(request.frame().url());
  return url.origin === DBA_ORIGIN && /^\/frame\/v1\.6\//.test(url.pathname);
}

export async function routeDbaBrowser(route, sites) {
  const request = route.request(), url = new URL(request.url());
  if (![DBA_ORIGIN, sites.dba].includes(url.origin)) return false;
  // The disposable local ingress preserves the canonical URL signed by the real
  // frame. Neither the DPoP proof nor any API/frame response body is rewritten.
  const response = await forwardLocal(route, sites.dba, url, url.origin === DBA_ORIGIN ? 'dba' : null);
  const headers = { ...response.headers(), 'access-control-allow-origin': request.headers().origin || DBA_ORIGIN };
  if (url.origin === DBA_ORIGIN && /^\/frame\/v1\.6\/(?:index\.html)?$/.test(url.pathname)) {
    // The local issuer returns a loopback approval/poll URL. Permit that exact origin
    // in this harness only; production CSP and every response body stay unchanged.
    headers['content-security-policy'] = headers['content-security-policy'].replace("connect-src 'self'", `connect-src 'self' ${sites.dba}`);
  }
  await route.fulfill({ response, headers });
  return true;
}
