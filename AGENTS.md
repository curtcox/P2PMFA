# Working in this repository

Guide for coding agents and new contributors. `CLAUDE.md` points here, so keep this file
current instead of copying it.

P2PMFA is person-to-person multi-factor authentication: tools and procedures that let two
people who know each other prove who they are, expose an impersonator, and cap the harm when a
deception is found late. The design is [`todo/master_plan.md`](todo/master_plan.md).

## Start here

| Question | Answer lives in |
|----------|-----------------|
| What is done and what is next? | [`TASKS.md`](TASKS.md), the only source of truth for status (see Work tracking) |
| Why and what, for everything | [`todo/master_plan.md`](todo/master_plan.md) |
| The protocol | [`spec/protocol-v0.md`](spec/protocol-v0.md), vectors in `spec/test-vectors.json` |
| What leaves the device, per feature | [`disclosures/`](disclosures/) (checked by CI) |
| Inbound URL forms | [`docs/links.md`](docs/links.md) |
| Problem reports: what they hold, how an owner turns them on | [`docs/problem-reports.md`](docs/problem-reports.md) |
| Threats and scam scenarios | [`docs/threat-model.md`](docs/threat-model.md), [`docs/scenarios/`](docs/scenarios/) |

## Repository map

```
app/                 The ID app (planned origin app.p2pmfa.org). Static, no build step, offline.
  js/core/           Protocol and words. WebCrypto only. Tests beside the code (*.test.js).
  js/                App modules: storage, checks, sessions, QR. `js/screens/` only shows things: it may not
                     import `store.js` or `providers/`, or read a pair's secret (lint). `services.js` is the only place that names
                     service origins (`docs/self-hosting.md`).
  vendor/            Fragment Kit modules (QR, 256t addresses, DBA frame client, dialog) copied
                     from node_modules by `npm run vendor`; never edit. Change them in the kit.
                     SubEtha's problem report client is pinned by hash in `scripts/vendor.mjs`.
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
| `npm run vectors` | Recomputes every vectors file in `spec/` with its Python reference and compares (`npm run vectors:write`; list in `scripts/vectors.mjs`). |
| `npm run lint` | ESLint. 0 errors. Includes the module boundaries in [`docs/architecture-checks.md`](docs/architecture-checks.md). |
| `npm run check:file-sizes` | Size limits with a ratchet; also the pre-push hook. |
| `npm run check:disclosures` | Every network call in `app/`, `site/` and `guarded-line/` is declared in `disclosures/`. |
| `npm run check:guarded-line` | The bundled guarded-line rules asset matches `app/js/red-flags.js` (`npm run guarded-line:write`). |
| `npm run check:sw` | `VERSION` in `app/sw.js` matches a hash of the files it caches. After any change in `app/`, run `npm run sw:write` last. |
| `npm run check:guides` | Printable guides in the app and site match their source (`npm run guides:write`). |
| `npm run check:duplication` | No new copied code (jscpd). The baseline counts copies per pair of files and only goes down (`-- --update-baseline`). |
| `npm run check:drift` | Every generator has a check, every check runs in CI, preflight and this table, and no generator names features or routes by hand. |
| `npm run check:services` | `app/_headers`, `app/index.html`, site pages, Worker routes and disclosures match the origins in `app/js/services.js` (`npm run services:write`). |
| `npm run check:vendor` | Vendored files match their recorded hashes and node_modules. |
| `npm run serve` | App on http://localhost:8710, site on http://localhost:8711. |
| `npm run test:e2e` | Playwright (Chromium and WebKit). Starts `serve` itself. |
| `npm run test:phase2:browser` | Five pinned local sibling Workers and two Chromium app stores. See `docs/phase2-integration.md`. |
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
- **A problem report never holds a key, a name, a circle, who verified whom or anything typed.**
  Record fixed names and small facts through `app/js/problem-log.js`, which leaves error messages out.
- **No covert features.** Nothing that hides from the person it concerns.
- **State each fact once.** New knowledge goes into the table, statement or generator that already
  holds that kind of fact, never a second copy or a special case in a validator:
  service origins in `app/js/services.js`; what a feature sends, and whether it is online, in
  `disclosures/` (use the generated `FEATURES`); addresses and which work before setup in
  `app/js/routes.js`; the database and its stores in `app/js/store.js`; directions, the pair-id
  pattern and other protocol constants in `app/js/core/protocol.js`; vectors in
  `scripts/vectors.mjs`. Import it or generate from it. If neither is possible, add a check that
  fails when the copy differs.
- Keep files under the size limits; split instead of growing.
- Commit small and often; pushes to `main` deploy all three Workers after CI passes (`docs/deploy.md`).

## Work tracking

Work is tracked in [TASKS.md](TASKS.md), a
[Tasklines](https://github.com/curtcox/todo/blob/82743030a7407ae35a89abcde853a261e8251a09134b2a2c74a07f55ff42eede/docs/formats/tasklines.md) list:
the only record of what is done, in progress and left. Plans in `todo/` hold the design; their tasks link to them. Run the command line as `npx tasklines` (below
as `tl`). Use it instead of editing the list by hand when it can make the change:
its edits are read back and refused if anything else would change.

1. At the start, `tl next --who claude` lists what you can do (a hook prints it).
   `tl show REF` explains a task.
2. Before working on a listed task, claim it: `tl start REF --who claude`. Commit
   the claim on its own.
3. Add a note for the next session only when there is something it needs:
   `tl note REF "…"`, one line.
4. Finish with evidence, in the commit with the work: `tl done REF --note "…"`.
   Or give it back with a reason: `tl release REF --who claude --note "…"`. Name
   the task's `^id` in the commit message.
5. New work found along the way: `tl add "Title" [fields]`, with `after:` or
   `needs:` if it waits on something. Don't start it unless asked.

- When the owner answers a decision task in a session, tick it and quote the answer. "Not now"
  is an answer too: `tl defer REF --until DATE`, or `--after NAME` for what it waits for.
- `[/]` means someone is working on it now. When work stops, release it and say what is left.
- Put notes in single quotes, or the shell replaces `$` and backquotes.
- Never tick a task assigned to someone else, or tagged `#external`; add a note
  instead. Tasks needing secrets, dashboards, payment or legal decisions are
  `who:curt`: prepare what can be prepared in code, then say what is left.
- Never use `--force` to get past a refusal without saying why in a note.
- Steps within one session stay in the session's own todo list, not here.
- Never put secrets in the list. Name what is needed: `needs:"npm token"`.
- Move finished tasks out only with `tl archive` (to [`TASKS-done.md`](TASKS-done.md)), and only
  when asked: it refuses any task that something left in the list still names.
- CI runs `tl check --strict`, so the list must stay free of warnings.

## Ecosystem principles

This repository is part of the 256t ecosystem and follows
[PRINCIPLES.md](https://github.com/curtcox/Tools-for-pages-with-state-in-URL-fragments/blob/main/PRINCIPLES.md).
Where these instructions and the principles disagree, the principles win unless a deviation below
says otherwise. Do not add an undeclared deviation: if a task needs one, ask the owner, and record
it here once approved (PRINCIPLES.md §13).

### Deviations

None open. The first audit against the default branch was on 2026-12-09, and the remaining rules
(§3.3.3, §6.2, §7.1, §7.2, §8.3.2, §10.2) were audited on 2026-12-16. Each entry here must be
backed by evidence in this repository. Remove an entry when it is fixed.

§4 does not apply: users pay SubEtha through their own accounts (todo/master_plan.md).
