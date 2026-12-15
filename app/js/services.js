/**
 * The only place this app names the services it can use (PRINCIPLES.md §3.2.1, §3.3.4). A fork or
 * self-hoster changes these origins, then follows docs/self-hosting.md: `npm run services:write`
 * updates the static files that cannot import this, and the checks list the privacy statements
 * to review.
 *
 * A DBA audience is the service's host, so each service must accept its own host as its audience,
 * and the DBA instance must list the services in its frame.
 */
export const SERVICES = Object.freeze({
  dba: 'https://devicebasedauth.org',
  subetha: 'https://subetha.us',
  cronly: 'https://cronly.org',
  hashbin: 'https://hashbin.org',
  content: 'https://256t.us',
  // This copy's own addresses. Keys in a web app belong to its origin: choose `app` once.
  site: 'https://p2pmfa.org',
  app: 'https://app.p2pmfa.org',
});

/** The host that names a service in DBA grants, such as `subetha.us`. */
export const audience = name => new URL(SERVICES[name]).host;
/** JSON for exact comparison with the audiences a DBA connection reports. */
export const audiences = (...names) => JSON.stringify(names.map(audience));
/** Services this app reaches with a signed DBA frame request. */
export const FRAME_AUDIENCES = Object.freeze(['subetha', 'hashbin', 'cronly'].map(audience));
