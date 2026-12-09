# Working in this repository

Guide for coding agents and new contributors. `CLAUDE.md` points here, so keep this file
current instead of copying it.

P2PMFA is person-to-person multi-factor authentication: tools and procedures that let two
people who know each other prove who they are, expose an impersonator, and cap the harm when a
deception is found late. The design is [`todo/master_plan.md`](todo/master_plan.md).

## Start here

| Question | Answer lives in |
|----------|-----------------|
| What is done and what is next? | [`STATUS.md`](STATUS.md), the only source of truth for status |
| Why and what, for everything | [`todo/master_plan.md`](todo/master_plan.md) |
| The protocol | [`spec/protocol-v0.md`](spec/protocol-v0.md), vectors in `spec/test-vectors.json` |
| What leaves the device, per feature | [`disclosures/`](disclosures/) (checked by CI) |
| Threats and scam scenarios | [`docs/threat-model.md`](docs/threat-model.md), [`docs/scenarios/`](docs/scenarios/) |

## Repository map

```
app/                 The ID app (planned origin app.p2pmfa.org). Static, no build step, offline.
  js/core/           Protocol and words. WebCrypto only. Tests beside the code (*.test.js).
  js/                App modules: storage, QR, screens.
  vendor/            Third-party code copied from node_modules by `npm run vendor`; never edit.
guarded-line/        S8 guarded line: Twilio Functions for the user's own account (no P2PMFA server).
site/                Public site (planned p2pmfa.org): procedures pack, printables, spec pointer.
spec/                Protocol spec, word list, test vectors, Python reference implementation.
disclosures/         One JSON statement per feature: what is sent, to whom, how to stop it.
docs/                Threat model, scenario scripts, spikes, security review log.
scripts/             Checks (file sizes, disclosures, vendor hashes) and the local server.
tests/e2e/           Playwright tests that drive two browsers through pairing and checks.
todo/ done/          Plans: open and finished.
```

## Commands

Node 22.13+ and Python 3 with `cryptography`. Run `npm install` first.

| Command | Use |
|---------|-----|
| `npm test` | Unit tests (Vitest). Run before every commit. |
| `npm run vectors` | Recomputes `spec/test-vectors.json` with the Python reference and compares. |
| `npm run lint` | ESLint. 0 errors. |
| `npm run check:file-sizes` | Size limits with a ratchet; also the pre-push hook. |
| `npm run check:disclosures` | Every network call in `app/`, `site/` and `guarded-line/` is declared in `disclosures/`. |
| `npm run check:guarded-line` | The bundled guarded-line rules asset matches `app/js/red-flags.js` (`npm run guarded-line:write`). |
| `npm run check:vendor` | Vendored files match their recorded hashes and node_modules. |
| `npm run serve` | App on http://localhost:8710, site on http://localhost:8711. |
| `npm run test:e2e` | Playwright (Chromium and WebKit). Starts `serve` itself. |
| `npm run test:phase2:browser` | Four pinned local sibling Workers and two Chromium app stores. See `docs/phase2-integration.md`. |
| `npm run test:account-circle:browser` | Real HashBin setup-draft handoff and account-circle screen acceptance with the local DBA frame. Same pinned stack and checkout variables. |
| `npm run test:evidence-publish:browser` | Encrypted-note export, publishing and read-only recovery on a bound account, following the same real local handoff/setup. |
| `npm run deploy` / `npm run verify:production` | Deploy the three Workers and check them live. See `docs/deploy.md`. |

## Rules

- **No custom cryptography.** WebCrypto in the browser; `cryptography` in the reference. Any
  change to a derivation changes the spec, the Python reference and the vectors in one commit.
- **Nothing leaves the device without a disclosure.** A new `fetch`, socket, beacon or remote
  URL fails CI until a file in `disclosures/` names it. The Phase 1 app sends nothing.
- **Plain words for people over 70.** Short sentences, large type, words not digits. No alarming
  verdicts: a failed check means "slow down and use another way", never "this is a fraud".
- **No covert features.** Nothing that hides from the person it concerns.
- Keep files under the size limits; split instead of growing.
- Commit small and often; pushes to `main` deploy all three Workers after CI passes (`docs/deploy.md`).

## Ecosystem principles

This repository is part of the 256t ecosystem and follows
[PRINCIPLES.md](https://github.com/curtcox/Tools-for-pages-with-state-in-URL-fragments/blob/main/PRINCIPLES.md).
Where these instructions and the principles disagree, the principles win unless a deviation below
says otherwise. Do not add an undeclared deviation: if a task needs one, ask the owner, and record
it here once approved (PRINCIPLES.md §13).

### Deviations

From the first audit against the default branch on 2026-12-09. Each entry is backed by evidence in
this repository; rules not yet checked are listed separately. Remove an entry when it is fixed.

- **§8.3.3, §10.5** The online-alert setup takes SubEtha bearer tokens typed into the app origin and
  keeps them in page memory (docs/online-alert-setup.md, `app/js/screens/callback.js`). Apps should
  reach services through the DBA frame. Plan: remove the token path and use the DBA frame that is
  already built (`app/js/providers/dba-frame.js`).
- **§3.3.4, §3.2.1** Service origins are hard-coded: SubEtha and cronly in
  `app/js/providers/http.js`, HashBin in `hashbin-operation.js` and `hashbin-practice.js`, 256t.us
  in `evidence-readback.js`, and DBA in `dba-frame.js`. Plan: move them into one configuration
  module that a fork or self-hoster can override.
- **§2.2** jsQR (Apache-2.0) is vendored without its license text (`app/vendor/jsQR.js`;
  `VENDOR.json` records only the license name). Plan: vendor jsQR's LICENSE and record its hash.
- **§5.3** Unknown or invalid `#/…` routes fall through to the home screen silently
  (`app/js/app.js`). Plan: show a visible "link not recognized" screen.
- **§12.1.1** The app has its own QR, 256t CID, fragment parsing and DBA-frame code rather than
  using Fragment Kit. Plan: owner to decide whether to adopt the kit or keep this as a permanent
  deviation.

§4 does not apply: users pay SubEtha through their own accounts (todo/master_plan.md).

Not yet audited: §3.3.3, §6.2, §7.1, §7.2, §8.3.2 (deprecation of frame v1.2 and v1.3), §10.2.
