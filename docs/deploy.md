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

1. A Cloudflare API token with **Workers Scripts: Edit**, **Workers Routes: Edit** and
   **Zone: Read** for the three p2pmfa zones (template "Edit Cloudflare Workers" works).
2. Repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
3. Repository variable `P2PMFA_DEPLOY_ENABLED` set to `true`.

```bash
gh secret set CLOUDFLARE_API_TOKEN
gh secret set CLOUDFLARE_ACCOUNT_ID
gh variable set P2PMFA_DEPLOY_ENABLED --body true
```

## Before every deploy that changes app files

Bump `VERSION` in `app/sw.js` so installed copies pick up the new files.

`npm run verify:production` checks that the live service worker exactly matches this checkout,
that both home pages and the guides load, that private test files are excluded and redirects
are correct. Run it before the owner tests in [`owner-checks.md`](owner-checks.md).
Procedure `.html` links may redirect once to the same path without `.html`; the verifier
requires that exact same-origin destination and checks it loads successfully.
Keep Workers' default HTML handling: `html_handling = "none"` causes `/` to return 404 even
when `index.html` is uploaded. The two roots are checked explicitly after every deploy.
