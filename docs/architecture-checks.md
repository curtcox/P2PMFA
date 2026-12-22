# Architecture checks

The review of 2026-12-20 found the same knowledge written down in several places and modules
reaching past their neighbours. This page says, for each finding, what would have flagged it, and
which tools this repository uses. Tool versions and counts are from 2026-12-21; the "before" code
is commit `5773dac`.

## What would have caught each finding

| Finding (task) | What would have flagged it | Status |
|---|---|---|
| Pair direction worked out inline 18 times (`^pair-direction`) | ESLint `no-restricted-syntax`. Copy detection cannot: each copy is one short expression. | In `eslint.config.js` |
| Separate list of setup-free routes; pair-id pattern repeated; docs not checked (`^route-table`) | A test that compares `docs/links.md` and panel routes with the table, and a lint rule for the pattern | `app/js/routes.test.js`, `eslint.config.js` |
| Feature names hard-coded in a generator (`^online-disclosure-field`) | A lint rule for bare IDs in app code. In generators, a search for hyphenated feature IDs and routes. | App code in `eslint.config.js`; generators in `npm run check:drift` |
| Seven hand-written transactions (`^storage-transactions`) | Copy detection: jscpd reports the ledger and mailbox copies. A lint rule stops new ones. | `eslint.config.js`; `npm run check:duplication` |
| `vectors` and `vectors:write` lists drifted (`^vectors-commands`) | A test that every reference and vectors file is in the list | `scripts/vectors.test.js` |
| Cache version raised by hand (`^sw-version`) | A generated value with `--check` | `npm run check:sw` |
| Comment about another repository (`^size-check-comment`) | Nothing automatic. Review only. | None |
| Service origins in the Phase 2 scripts (`^test-origins`) | The origin test, once it covered `scripts/phase2-*.mjs` | `scripts/build-services.test.js` |
| Request-forwarding block copied five times (`^test-origins`) | Not jscpd at 50 tokens: it did not report the block. At 30 tokens it links three of the five copies, among 543 reports. | One helper, `scripts/phase2-forward.mjs` |
| No written rule (`^single-source-rule`) | Not a tool's job | `AGENTS.md` |
| 30 of 37 screens import `store.js` or `providers/`, and some derive keys (`^screen-boundaries`) | An import rule, and a rule against reading `.secret` in a screen | `scripts/import-boundaries.mjs`; no exceptions |

## Tools considered

**ESLint core rules: chosen.** `no-restricted-syntax` and `no-restricted-imports` need no new
dependency, run in the editor and in `npm run lint`, and carry a message that says what to use
instead. The rules we need are few and by folder: screens may not import `store.js` or
`providers/`, and only `providers/` may call `fetch`. Limit: in flat config a later block replaces
the same rule from an earlier one, so shared selectors are named constants at the top of the file.

**jscpd: chosen (`npm run check:duplication`).** MIT, and version 5.4.4 has no npm dependencies. On the
before code, over `app/`, `guarded-line/`, `scripts/` and `tests/` without vendored and generated
files:

| Smallest copy | Before | After today's tasks |
|---|---|---|
| 50 tokens | 131 copies, 661 lines (2.7%) | 128 copies, 642 lines (2.6%) |
| 30 tokens | 543 copies, 2,139 lines (8.9%) | 529 copies, 2,080 lines (8.5%) |

Use 50 tokens. At 30 most reports are ordinary short code. The total hardly moves when a real
problem is fixed, so a limit on the total would miss new copies hidden by unrelated clean-up. The
ratchet therefore counts copies per pair of files, in `scripts/duplication-baseline.json`.

**dependency-cruiser: not now.** It checks import paths well and finds cycles, but adds 18
dependencies for two folder rules that ESLint already covers. Reconsider if we need rules about
indirect imports or cycles.

**eslint-plugin-boundaries: not now.** It suits many layers with rules between them. We have three.

**eslint-plugin-sonarjs `no-duplicate-string`: not chosen.** It ignores strings shorter than ten
characters, so it would have missed `'a2b'`, `'pairs'` and `'reminders'`, and it cannot say where a
string belongs.

**knip: not chosen.** It finds unused files and exports, which was not one of the findings.

**Drift checks of our own: chosen.** Where one fact must appear in two places, generate the second
and fail when it differs. Existing examples: `check:services`,
`check:disclosures`, `check:guarded-line`, `check:sw`. `npm run check:drift` makes sure each generator
has such a check and that every check runs in CI and in preflight.

## Choosing a check

1. Remove the second copy if you can.
2. If it must exist, generate it and add a `--check`.
3. If it cannot be generated, compare the two in a unit test.
4. If the problem is a way of writing code, use `no-restricted-syntax` with a message naming the
   right helper.
5. Leave general copy detection to find what nobody thought of.
