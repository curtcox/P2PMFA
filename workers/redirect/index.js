/** Permanent redirect to the same path on https://p2pmfa.org. Sends and stores nothing. */
export const TARGET = 'https://p2pmfa.org';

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
