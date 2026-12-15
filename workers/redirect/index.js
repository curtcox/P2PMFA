/** Permanent redirect to the same path on the public site. Sends and stores nothing. */
import { SERVICES } from '../../app/js/services.js';

export const TARGET = SERVICES.site;

export function redirectFor(requestUrl) {
  const url = new URL(requestUrl);
  return `${TARGET}${url.pathname}${url.search}`;
}

export default {
  fetch(request) {
    return new Response(null, {
      status: 301,
      headers: { Location: redirectFor(request.url), 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains', 'Referrer-Policy': 'no-referrer' },
    });
  },
};
