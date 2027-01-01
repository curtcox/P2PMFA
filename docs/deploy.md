# Deploying

Three Cloudflare Workers, all static or near-static, in the account that holds the p2pmfa zones:

| Worker | Config | Serves | Custom domains |
|--------|--------|--------|----------------|
| `p2pmfa-app` | `wrangler.app.toml` | `app/` (static assets, `app/_headers`) | app.p2pmfa.org |
| `p2pmfa-site` | `wrangler.site.toml` | `site/` (static assets, `site/_headers`) | p2pmfa.org |
| `p2pmfa-redirect` | `wrangler.redirect.toml` | `workers/redirect/index.js`, 301 to p2pmfa.org | www.p2pmfa.org, p2pmfa.com, www.p2pmfa.com, p2pmfa.net, www.p2pmfa.net |

`*.test.js` files are kept out of the uploads by each root's `.assetsignore`.
CI also packages verified committed files for independent rebuilds and optional signed
HashBin publication. See [`releases.md`](releases.md); publication does not deploy the app.

The app's origin, `https://app.p2pmfa.org`, must never change: pair secrets are stored per
origin, so moving it would strand every pair.

## By hand

```bash
npx wrangler login
npm run deploy
npm run verify:production
```

`npm run deploy` deploys the app, then the site, then the redirect. Custom domains are created
on first deploy if the zone is in the account.

## From CI

The `deploy` job in `.github/workflows/ci.yml` runs on pushes to `main` after every check
passes. It stays off until all of these are set:

1. An environment `production` at GitHub, limited to the branch `main`, so that no other branch's
   workflow can read the token.
2. In it, the secret `CLOUDFLARE_API_TOKEN`: a Cloudflare account token with **Editor** on the three
   Workers by name and **Workers Routes: Edit** on the three p2pmfa zones. Editor cannot create a
   Worker, so deploy new ones by hand first. The template "Edit Cloudflare Workers" also works, but
   it can change every Worker in the account.
   The token in use expires on 2028-01-01: replace it before then, or deployments stop.
3. Repository secret `CLOUDFLARE_ACCOUNT_ID`.
4. Repository variable `P2PMFA_DEPLOY_ENABLED` set to `true`.

```bash
gh secret set CLOUDFLARE_API_TOKEN --env production
gh secret set CLOUDFLARE_ACCOUNT_ID
gh variable set P2PMFA_DEPLOY_ENABLED --body true
```

If `main` has moved on by the time a push is ready to deploy, its `deploy` job skips and still
passes, with a "Deploy skipped" notice. The newer push deploys once its own checks pass.

## Before every deploy

1. If any file in `app/` changed, run `npm run sw:write`. It sets `VERSION` in `app/sw.js` from the
   cached files so installed copies pick up the new ones; `npm run check:sw` fails in CI if you forget.
2. Run the local pre-deploy gate and browser tests on a clean checkout:

```bash
npm run preflight
npm run test:e2e
```

`npm run preflight` runs lint, file-size limits, disclosure checks, vendor hashes, printable-guide
checks, guarded-line asset checks, the service worker cache version, the architecture checks
([`architecture-checks.md`](architecture-checks.md)), all seven Python protocol-vector checks, unit tests (including
the static site link check and local verification of `scripts/verify-production.mjs`), reproducible
release packaging (`release:build` + `release:verify`), and Wrangler `--dry-run` packaging for all
three Workers.

3. Deploy and verify live:

```bash
npm run deploy
npm run verify:production
```

`npm run verify:production` checks that:
- `app.p2pmfa.org/` serves `app/index.html` byte-for-byte with strict security headers (CSP,
  HSTS, COOP, CORP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`);
- `/sw.js` matches this checkout byte-for-byte with `Cache-Control: no-cache`, and **every file
  listed in `app/sw.js`** returns HTTP 200 (allowing one exact same-origin `/index.html` to `/` redirect);
- private `*.test.js` files return 404;
- `p2pmfa.org/` and **every procedure and print page** in `site/` load with strict headers
  (accepting at most one exact same-origin `.html`-stripping redirect);
- all five redirect domains return 301/308 to `https://p2pmfa.org` with HSTS and `no-referrer`.

Right after a deploy, new files can take a few seconds to appear everywhere. CI uses
`npm run verify:production -- --wait`, which retries for about 90 seconds until every check passes.

Run `npm run verify:production` before the owner tests in [`owner-checks.md`](owner-checks.md).
Keep Workers' default HTML handling: `html_handling = "none"` causes `/` to return 404 even
when `index.html` is uploaded.

## Scope of pending deploy vs sibling services

Deploying the three P2PMFA Workers publishes all built **offline/local features** (Phases 1–6
and Fragment Kit FK1–FK2: encrypted response-note export/opening, local disclosure panel,
slow-down screen, relationship prompts, red-flag checker, call-log monitor, speakerphone
listener, guarded-line offline `.env` builder, NFC/FIDO2 tokens, offline circle vouching,
payment-change check, office device, meeting check, Procedures pack v2 + D6 duress phrase + P12
at-work guide, and `#/check`, `#/sign-link`, `#/verify-link`).

Optional online features (SubEtha alerts/background push, Cronly reminders, HashBin account-circle
and encrypted evidence publishing) stay **off by default** and require explicit per-feature consent
plus the owner's own accounts. Their sibling service enhancements currently live on isolated
branches (`docs/phase2-integration.md`) and must be merged/deployed in those repos before live
production acceptance of online flows.

## Rollback

Cloudflare keeps prior Worker versions. To roll back any Worker individually:

```bash
npx wrangler rollback -c wrangler.app.toml
npx wrangler rollback -c wrangler.site.toml
npx wrangler rollback -c wrangler.redirect.toml
```

Rolling back `p2pmfa-app` never deletes pair keys (IndexedDB stays on `https://app.p2pmfa.org`),
but never downgrade IndexedDB schema versions without checking migration compatibility in
`app/js/store.js`.
