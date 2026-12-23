# Running your own copy

The app and site are static files. The app's offline features need no service at all. To publish
a fork, or to point the app at your own service instances, change configuration only.

## Service origins

1. Edit the origins in [`app/js/services.js`](../app/js/services.js). Nothing else in the app's
   code names a service host, and a unit test keeps it that way.
2. Run `npm run services:write`. It updates the static files that cannot import the module,
   including the Content-Security-Policy in `app/_headers` and the DBA frame address in
   `app/index.html`.
3. Run `npm run check:services` and `npm run check:disclosures`. They fail until a statement in
   [`disclosures/`](../disclosures/) names each new host. Review those statements by hand, because
   you are telling people who receives their information. Then run `npm run disclosures:write`.
4. Run `npm run sw:write` so installed copies fetch the new files.

Each service must accept its own host as its DBA audience. Your DBA instance must list the
services in its frame; the devicebasedauth.org frames list only the default sites.

Change origins before people start using a copy. Saved alert routes, reminders and receipts belong
to the service that issued them and do not move to another one.

## Problem reports

A new copy has no "Report a problem" button and sends no reports. To take them, use a topic of your
own: see [problem-reports.md](problem-reports.md).

## Web addresses

`site` and `app` in `app/js/services.js` are this copy's own addresses. Choose the app's address
once: keys in a web app belong to its origin. `npm run services:write` also updates the routes in
`wrangler.app.toml` and `wrangler.site.toml` and every mention in the site pages. The optional
redirect Worker sends its routes to `site`; edit its extra domains in `wrangler.redirect.toml` and
`DEFAULT_REDIRECTS` in `scripts/verify-production.mjs`.

Any static host works if it sends the headers in `_headers`. See [deploy.md](deploy.md) for the
Cloudflare setup. The guarded line runs in your own Twilio account
([guarded-line.md](guarded-line.md)).

## Local mode

No third-party account is needed to run or test locally:

- `npm run serve` serves the app on `http://localhost:8710` and the public site on
  `http://localhost:8711` with each root's `_headers` applied. All Phase 1 and offline features work
  with zero external services.
- `npm run test:phase2:browser` runs the optional online features against local copies of the five
  sibling Workers (`device-based-auth`, `hashbin.org`, `cronly`, `subetha`, `tally`) with no live
  accounts ([phase2-integration.md](phase2-integration.md)).
