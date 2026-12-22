/** The one way browser requests for a real service origin reach its disposable local Worker. */
import assert from 'node:assert/strict';
import { SERVICES } from '../app/js/services.js';

/** Tells the local Worker entry (phase2-browser-entry.mjs) which canonical URL the page signed. */
export const BROWSER_ORIGIN_HEADER = 'X-P2PMFA-Browser-Origin';

/**
 * Fetches `url`'s path from the loopback Worker at `local`. Redirects are never followed and
 * nothing is retried, so a request cannot leave this machine or be sent twice.
 * @param {string | null} service name in SERVICES to present as, or null to send the request untagged
 */
export function forwardLocal(route, local, url, service) {
  const target = new URL(local);
  assert(target.protocol === 'http:' && target.hostname === 'localhost' && target.origin === local, 'Forward only to a local Worker');
  return route.fetch({ url: `${target.origin}${url.pathname}${url.search}`,
    headers: { ...route.request().headers(), ...(service ? { [BROWSER_ORIGIN_HEADER]: SERVICES[service] } : {}) },
    maxRedirects: 0, maxRetries: 0, timeout: 15000 });
}
