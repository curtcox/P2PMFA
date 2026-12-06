# P2PMFA status

**This file is the single source of truth for project status.** If another document disagrees
with it, this file wins.

- **Last updated:** 2026-12-06
- **Overall:** Phase 0 and Phase 1 code is built and tested. Domains confirmed (D4). First
  deploy done 2026-12-02 by hand: app.p2pmfa.org, p2pmfa.org, and .com/.net redirects are live.
  Device unlock, local limits checkup and response runbook deployed 2026-12-02; follow-up
  e54dc24 fixes live code rotation and late camera cleanup. Its CI and production checks pass.
  Encrypted response-note export, offline opening and the local disclosure panel are built;
  not deployed yet. Optional SubEtha setup now supports explicit consent and tab-only tokens;
  no production account is configured.
  Signed side-channel questions and answers, key comparison and a clearly labelled HashBin
  practice publishing flow are built; production integration remains.
  Phase 2's local service checkpoint now checks a real HashBin upload through circle-gated
  DBA credentials, Cronly one-shots and a per-pair encrypted SubEtha practice alert opened by
  a separate account; production service binding and joined app acceptance remain.
  DBA now has a local-only persistent service-circle attachment prerequisite with exact
  account consent, uncached per-action enforcement and announced release. HashBin now has a
  local-only account-owned publishing/retention barrier with original-account
  attachment recovery, alternate-credential refusal and guarded unlink/move/restore paths.
  Production deployment and real-device acceptance remain.
  Durable encrypted local inbox/outbox storage is built, including restart recovery,
  stop-revision guards and atomic invalidation on pair deletion/key refresh. Disabled SubEtha
  dispatch, explicit own-account setup and encrypted practice verification are built.
  DBA device sign-in and opt-in browser background alerts are built; real-device and production acceptance remain. No text/call escalation is enabled.
  Cronly encrypted practice reminders now have scoped DBA setup, reviewed prices, durable scheduling, lost-reply recovery and explicit cancellation; not deployed.
  Provider requests now pin JSON bytes/statuses before asynchronous authorization and reject
  non-object receipts; Cronly status/cancellation pin original expectations before requesting.
  Cronly receipt checks now preserve verified state/run identity across independent readback,
  reloads and unknown results, rejecting regressed states and substituted runs.
  Saved reminders now have separately consented SubEtha storage checks using the original
  connected sending route, with exact receipt verification and offline proof display.
  Independent local claims and stop/pair-change fences prevent stale results. No reminder is re-sent.
  Real callback requests now share a durable ten-minute intent per route across tabs and
  restarts; only one dispatch claim succeeds. A short callback page now reuses verified
  sending routes with separate consent, DBA/token connection, sending and read-only recovery.
  A local saved-alert access boundary now separates unread metadata from explicit decryption,
  guarded read marks and dismissal. A short receiving inbox now shows unread summaries and
  opens saved messages offline, with local read/dismiss actions and notification routing.
  Foreground receiving now fences inbox/replay commits on disconnect. Verified saved-route
  reconnects have foreground-only DBA scopes. A short receiving page now separates consent,
  connection and a one-time inbox check, with exact approved-grant checks and local viewing.
  Signed-check intents now share durable pending questions/answers across tabs, support
  not-me correction of an uncertain Yes, and have exact-message receipt recovery. A short
  signed-check page now joins saved local answers, separately consented route connection,
  explicit questions/answers and read-only receipt recovery. Not deployed; provider and
  real-device acceptance remain.
  HashBin checks exact raw bytes before storage or debit and carries the bound publishing
  resource into circle approvals. New bytes require reconnecting; broad or substituted resources
  are refused. The service prerequisite is pushed on an isolated branch; not deployed.
  New practice operations now bind retention, cap, type and ID as well as file bytes. HashBin
  persists one dispatch claim and an authenticated original-charge receipt; uncertainty never
  reopens dispatch. The app pins the original account before sending and supports separately
  connected read-only recovery and offline charge proof. Production account-wide binding and real-device acceptance remain.
  Joined Chromium acceptance now exercises offline pairing/signing comparison, two-way
  practice verification and signed question/Yes/not-me exchange through the real local
  SubEtha Worker. Both stores retain not-me warnings offline while DBA approval stays pending.
  Deliberately lost real answer replies recover after reload with read-only exact-message checks;
  an uncertain Yes can still be corrected, and its later receipt cannot undo not-me. Repeated
  inbox reads deduplicate. These signed checks use scoped local tokens; production and human
  reach remain.
  Joined callback acceptance now races two connected Chromium tabs through one real SubEtha
  publication, loses its success reply and recovers the exact receipt after reload without
  another send. The paired receiver saves it unread, opens and dismisses it offline, and
  rejects replay after dismissal. Callback actions leave DBA approval pending; human reach remains.
  Real local DBA browser acceptance now uses the immutable frame and approval page for exact
  callback and subscribe-only grants, one encrypted callback, offline opening and persisted-device
  reconnect. Owner dashboard revocation is checked after status-list publication, with local
  verifier caching disabled. Production sign-in, revocation latency and real devices remain.
  S5 encrypted response-note publishing now has separate consent, local matching-key checks,
  exact-operation circle grants, a ciphertext-only durable ledger and original-charge/byte
  verification. Uncertain uploads recover through read-only original-account permission.
  Keys never enter the publication record or requests. Short files only; not deployed.
  A CI follow-up now keeps WebKit provider fixtures local despite service-worker routing bypass,
  replays saved cache bytes for WebKit offline reloads, uses portable screenshot paths, and
  lets foreground setup stop saved alerts when PushManager is unavailable. Signed-inbox tests
  select exact alerts; transcript file tests keep WebKit network blocked while allowing local
  reads; receipt screenshots capture the relevant panel within engine limits. Not deployed.
  HashBin account-circle app setup now imports public own-account drafts, separates consent,
  connection and activation, and retains durable single-dispatch claims. Original-account
  read-only recovery and full-day release review stay separate from explicit HashBin status
  updates. Saved proof opens offline. Real local HashBin/DBA adapter acceptance now checks a
  lost activation success, exact read-only release timing/cancellation, denied write powers
  and a separately authorized status update. The actual screen now passes local frame/service
  acceptance: two-tab activation, lost-success recovery, full-day review/cancellation, separate
  update recovery and offline proof after stop. Distinct bounded read allowances require exact
  fresh approval when switching flows. Production activation and real devices remain.
  HashBin's actual setup-draft handoff now passes visible own-account local sign-in,
  preparation/reload/reprepare identity, exact fee/metadata and genuine JSON download checks.
  Preparing, restoring and downloading leave balances, uploads and service attachments unchanged.
  Paste/file imports deduplicate locally; the handoff restores the original draft after real activation.
  Dependabot alert #2's development-only `glob` chain is removed by upgrading ESLint to 10.16.
  Flat configuration preserves lint coverage/rules and vendor exclusion; clean install,
  audit, lint and unit checks pass. Development now needs Node 22.13 or newer.
  CI deploys are off until a token is added (`docs/deploy.md`). Phase 1's exit tests with real phones and with people over 65 are owner work.

Design: [`todo/master_plan.md`](todo/master_plan.md). Protocol: [`spec/protocol-v0.md`](spec/protocol-v0.md).

| Symbol | Meaning |
|--------|---------|
| ✅ | Done and verified |
| 🟨 | Built; a live or owner step remains |
| ⬜ | Not started |
| ❓ | Needs an owner decision |

Owner: `code` (this repo), `ops` (accounts, DNS, devices), `owner` (a decision or a person).

## Phase 0: foundations

| Item | State | Owner | Notes |
|------|-------|-------|-------|
| Repo skeleton (AGENTS, STATUS, spec, app, site, docs, CI, file-size check, pre-push hook) | ✅ | code | `.github/workflows/ci.yml` |
| Threat model and scenario scripts | ✅ | code | `docs/threat-model.md`, `docs/scenarios/` (10 scripts) |
| Procedures pack v1 (P1–P4, P8) and printables | ✅ | ops | Live at https://p2pmfa.org (2026-12-02). |
| Protocol spec v0 for A1–A3 (+A8 ratchet, H2 grid) with vectors | ✅ | code | Python reference and WebCrypto agree on every vector (`npm run vectors`, `npm test`). Exit criterion "two independent implementations" met. |
| Disclosure statement format and CI check | ✅ | code | `disclosures/`, `npm run check:disclosures`; the app shows its statement word for word. |
| Spike: web key storage | 🟨 | ops | `docs/spikes/web-key-storage.md`. Desktop engines done; iOS and Android devices pending. |
| Spike: X25519 and word codes in browsers | ✅ | code | WebCrypto X25519 in Chromium, WebKit, Node 22. |
| Spike: CPace | ✅ | code | `docs/spikes/cpace.md`: no audited library; A6 stays out of the core. |
| External review of the spec | ⬜ | owner | D8. Questions listed in spec §8. |

## Phase 1: ID app (`app/`)

| Item | State | Owner | Notes |
|------|-------|-------|-------|
| A1 in-person pairing by QR with commitment and confirmation words | ✅ | code | Text fallback marks the pair "remote" (lower trust). |
| A2 per-pair, per-direction rotating word codes | ✅ | code | 5-minute windows, ±1 window accepted; live window-transition regression test covers the screen timer. |
| A3 request-bound challenge, kind shown to the prover first | ✅ | code | Relay scenario covered in e2e. |
| A8 non-extractable key storage, refresh-together ratchet, one-step undo | ✅ | code | Automatic ratchet needs a network channel (Phase 2). |
| Trust levels, drill mode with history, calm slow-down screen | ✅ | code | |
| H2 paper code grid (print, check, give, used cells) | ✅ | code | |
| Offline: service worker, no network after load | ✅ | code | e2e asserts no outside requests; Chromium reloads offline. |
| WebKit e2e | ✅ | code | All e2e tests pass in CI on Linux WebKit. Playwright's macOS WebKit build crashes storing CryptoKeys, so it is skipped locally on macOS (spike doc). |
| Device unlock before showing codes (A8, stolen phone) | 🟨 | code/ops | Optional WebAuthn platform gate with required user verification; offline Chromium virtual-authenticator test passes. Real-phone checks in `docs/owner-checks.md` pending. UI lock, not encryption of stored keys. |
| Exit: two real phones in airplane mode pair and verify both ways | ⬜ | ops | Needs a deployed HTTPS origin and two phones. |
| Exit: five people over 65 complete a check in < 30 s | ⬜ | owner | Usability session. |
| Deploy: app.p2pmfa.org, p2pmfa.org, .com/.net redirects | 🟨 | ops | Approved follow-up e54dc24 live 2026-12-02; both homepage 404s fixed, canonical procedure links and www redirects verified. Two fresh Chromium contexts paired and checked offline against the deployed app. CI token and `P2PMFA_DEPLOY_ENABLED` remain. |
| Publish builds by hash on hashbin (§8) | 🟨 | code/ops | Deterministic committed-source archive, per-file SHA-256 manifest and independent byte-for-byte rebuild check built. CI saves verified artifacts; optional pinned DBA Actions publish with signed workload provenance (`docs/releases.md`). Owner must configure a linked-account trust policy via `P2PMFA_HASHBIN_POLICY`; no HashBin build published yet. |

## Phase 2: slow down, circle, limits

| Item | State | Owner | Notes |
|------|-------|-------|-------|
| S4 HashBin account-circle app setup and release review | 🟨 | code/ops | `#/account-circle` imports a public own-session draft, pins original identities/scopes/fee, reads exact live policy and separately activates through bounded DBA grants. Durable cross-tab claims prevent repeating uncertain activation or status updates. Read-only recovery and original full-day release review preserve protection; a separate one-use check can update HashBin from original DBA status. Offline snapshots, changed identities/policy, failed durable writes, stop and navigation are covered by unit, Chromium and WebKit fixture tests (`docs/account-circle.md`). At most twenty retained records. Pinned real HashBin/DBA adapter checks pass for lost activation success, read-only recovery/release timing and a separate status update. Actual frame 1.3/1.2 and HashBin screen acceptance now passes via `npm run test:account-circle:browser`: real exact owner approvals, persisted two-tab activation race, lost-success recovery, read-only full-day release/cancellation review, separately approved lost-update recovery, stop preserving protection and offline proof. Distinct bounded read allowances prevent reuse of a broader setup credential for review. Not deployed; production activation and real devices remain. |
| S4 HashBin setup-draft handoff acceptance | ✅ | code | The same focused/full browser commands now start at the actual HashBin handoff page: visible own-account local sign-in, exact public draft/price, reload/reprepare identity, preview clearing, real JSON download and both paste/file imports into one local record. Preparation/restoration/download leave balances, uploads and service attachments unchanged; the original draft restores after activation. Static redirects resolve locally and the fixed app link maps only its navigation to loopback; response bodies and API receipts remain real (`docs/account-circle.md`). Production sign-in, deployment and real devices remain. |
| P5 limits checkup | ✅ | code | Seven provider-guidance topics, saved local choices, printable public checklist. No bank settings are changed by this app. |
| S5/P6 golden-hour runbook | 🟨 | code/ops | Offline steps, payment-method guidance, private timeline and explicit unencrypted file/print export built. Official US guidance linked. Encrypted HashBin publishing is built separately below; production remains. |
| S5 encrypted HashBin publishing | 🟨 | code/ops | `#/evidence/publish` locally authenticates a short encrypted file with its matching key, then clears file choices and saves only ciphertext. Separate consent, exact-operation one-use/one-cent/one-month circle grants, live policy/account pinning, durable duplicate-file reservation and atomic dispatch claims, independent receipt/raw-byte verification, read-only original-account recovery and offline proof built (`docs/evidence-publishing.md`). Keys/plaintext never enter publishing records or requests. Stop/navigation/hide, concurrency, failed writes, changed accounts/policy and wrong-key/size checks covered. Pinned real HashBin/DBA service acceptance includes encrypted invented notes and lost-success recovery. At most sixteen KiB per file and twenty retained local records. Not deployed; production, real-device/HashBin browser and account-binding acceptance remain. |
| S5 encrypted response-note export and opening | ✅ | code | Separate AES-256-GCM bundle and secret key files, offline recipient screen with no setup required, independent Python reader and shared vectors (`spec/evidence-v1.md`). Cross-device browser tests cover tampering, wrong keys, file limits and late-result cleanup. WebKit file tests block network requests because its offline switch blocks local file reads too. Original notes stay local and unencrypted. Not deployed; real-phone checks (`docs/owner-checks.md`) remain; encrypted HashBin publishing is built separately below. |
| D9 sibling dependency plans | ✅ | code | DBA `todo/p2pmfa_circle.md` (B19), Cronly `todo/one_shot_runs.md` (B5), SubEtha `docs/p2pmfa-dependencies.md`; committed and pushed in each repository. Runtime checkpoints are built on isolated branches; integration and production deployment remain. |
| S6 disclosure panel foundation | 🟨 | code | Offline panel generated from reviewed feature statements, expandable privacy details, persistent stop control, cross-tab abort guard and bounded local request journal built (`docs/sharing.md`). Local features remain on-device. Circle alerts now have a separately consented own-account setup. Synthetic-adapter regressions cover consent, concurrent stop/grant races and journal failures; Chromium and Linux WebKit checks cover offline access, upgrade from database v1, concurrent history writes and blocked upgrades. SubEtha consent and manual foreground transport are joined; text/call escalation and production acceptance remain; not deployed. |
| S2 offline slow-down button and screen | ✅ | code | One-tap `#/slow-down` screen works offline (including before setup) with spoken hang-up script, persistent 10-minute local reminder timer, calm checklist, pair-check shortcuts and response link. Clearly states no one is alerted automatically and no bank payment is paused. |
| S2 short callback request flow | 🟨 | code | Slow-down and pair pages link to a short callback screen for verified sending routes only. Separate consent/connect/send steps, DBA ten-cent permission caps or tab-only tokens, one ten-minute durable intent per route, callback-only readback recovery and offline saved receipt display. Two-tab publication, stop, policy/key changes, immediate navigation disconnect and hidden-page cleanup covered (`docs/callbacks.md`). No automatic texts/calls or wait changes. Not deployed; phone delivery and human-reach acceptance remain. |
| S2 short saved-alert inbox | 🟨 | code | Home/pair links and background notification clicks open a local inbox with unread metadata, explicit authenticated opening and guarded read marks, practice labels, not-me warnings, dismissal with retained replay protection, expiry and immediate hide/navigation clearing (`docs/saved-inbox.md`). Works offline and after stop; sends no acknowledgement or provider request. Notification routing retains device unlock. Not deployed; real-device and human-reach acceptance remain. |
| S2 short incoming-alert checks | 🟨 | code | Saved inbox/pair links offer a short reconnect/check page for verified receiving routes. Separate consent/connect/read actions, tab-only tokens or DBA subscribe-only exact-topic grants with a ten-cent cap; approved scope widening is rejected. Reads authenticate and save messages without displaying contents, publishing, acknowledging or enabling push. Partial batches and navigation/hide/stop cancellation covered (`docs/receiving.md`). Not deployed; provider and real-device acceptance remain. |
| A4 short signed-check page | 🟨 | code | Pair and opened-inbox links offer saved questions, answers and receipts offline, plus separately consented DBA/token connection to verified sending routes. Explicit practice/real questions, pending-intent sharing, uncertain Yes correction to not-me and exact-message read-only recovery; expiry, concurrent tabs, navigation/hide/stop, policy/key changes and narrow ten-cent DBA grants covered (`docs/side-channel-checks.md`). Incoming checks remain a separate explicit receiving action. Signed answers do not approve protected actions or skip waits. Not deployed; provider and real-device acceptance remain. |
| S2/A4 joined browser/service checkpoint | ✅ | code | `npm run test:phase2:browser` adds two separate Chromium IndexedDB stores and service-worker caches to the pinned four-Worker check. Visible offline pairing/signing setup, explicitly consented scoped-token connection, both route practices, signed question/Yes/not-me exchange, exact service receipts and offline warnings are joined to real SubEtha storage. Lost real answer replies, reload recovery without another POST, correction of uncertain Yes, not-me precedence and replay deduplication are covered. Short callback acceptance races two connected tabs through one real publication, recovers its deliberately lost success after reload by readback, saves it unread in the paired store, opens/dismisses offline and refuses replay after dismissal. The real DBA request remains pending after signed replies and callbacks. Actual local frame/approval-page sign-in, scoped sending/subscribe-only receiving, persisted reconnect and dashboard revocation are also covered. Canonical-host routing and local CSP/CORS are adapted only in the harness; no production traffic, native notification or human-reach claim (`docs/phase2-integration.md`). |
| S2 encrypted circle-alert format | ✅ | code | Per-pair, per-direction HKDF/AES-GCM envelopes, fixed-size payloads, short expiry and required atomic replay-claim callback. WebCrypto and independent Python agree on shared vectors; isolated offline exchange passes in Chromium and macOS WebKit (`spec/circle-alert-v1.md`). Optional foreground SubEtha transport uses separate consent. A4 signature/presence checks remain. |
| S2 durable encrypted inbox | ✅ | code | Database v3 preserves prior local data. Ciphertext and replay markers commit atomically, unread content survives tab closure, and dismissal/rebinding retain live replay protection. Bounded stores, strict write durability, clock rollback and late-close/wipe guards (`docs/alert-mailboxes.md`). Optional receiver setup verifies an encrypted practice and reads only on explicit taps. |
| S2 durable encrypted outbox | ✅ | code | One exact envelope per stable intent id, atomic attempt claims, crash/restart uncertainty, token-fenced reconciliation storage and no automatic retry. Stops revoke old bindings and cancel unsent work across tabs while local inbox content remains readable. Pair deletion/epoch changes atomically retire mailboxes; renaming preserves them. Browser-process restart, capacity, concurrent tabs and aborted writes covered (`docs/alert-mailboxes.md`). SubEtha dispatch/readback is joined locally; real provider contracts are checked separately. Explicit own-account setup and practice-bound subscriptions are joined; background browser delivery is separately consented; no text/call escalation. |
| S2 SubEtha provider adapter | 🟨 | code | Adapter with fixed destinations, per-request sharing guard, abort/size/time bounds, account pinning, exact POST plus stored-message receipt checks and bounded reader polling (`docs/providers.md`). All inbox reads enforce topic and batch bounds; encrypted publication bytes and idempotency identity stay fixed across awaits. Joined to durable local mailboxes in `app/js/alert-dispatch.js` (dispatch-before-confirm, reload reconciliation, cross-tab stop fencing and deduplicated inbox receipt). Explicit foreground own-account setup is built; no production account is configured. |
| DBA device sign-in foundation | 🟨 | code | Pinned v1.2 signing-frame client and credential-free HTTP boundary built with exact-origin/release checks, visible approval, response bounds and abort handling. Explicit sign-in UI and signed SubEtha transport are joined. The pinned browser checkpoint now uses the actual immutable frame and local approval page, exact route/action/ten-cent grants, persisted reconnect and owner dashboard revocation after real status-list publication. Local verifier caching is disabled; production sign-in and revocation latency remain. SubEtha scoped policy read support is on approved branch `codex/p2pmfa-device-topic-read` (`8e0a942`); production merge/deploy remain. |
| S2 verified subscription setup | 🟨 | code | Read-only private-topic checks and immutable local provider binding built. Enforces one reader, poll-only delivery, short retention, bounded cost and direction from the saved pair role. Explicit consent, tab-only tokens, trusted topic comparison, encrypted receiver practice, sender human confirmation and immutable pair/topic binding are joined (`docs/online-alert-setup.md`). Restart, lost-reply, stop/late-result, policy/account change, wrong-key/reflection, hidden-page and proof-expiry regressions pass. Receiver-owned inboxes support separate background permission and DBA sign-in; no production account is configured. |
| A4 signed presence format | 🟨 | code | Draft separate ECDSA P-256 signatures inside fixed-size per-pair AES-GCM envelopes; authenticated signing-key offers, explicit pinning contract, request/reply digest binding and short expiry built with independent Python/WebCrypto vectors (`spec/presence-v1.md`). Explicit signing-key comparison, durable two-way questions/answers, replay protection, expiry/no-answer and not-me precedence are joined to foreground and worker inboxes. Chromium key setup and late-key-change checks pass. No identity reply acts as a DBA approval; production and real-device acceptance remain. |
| S4 persistent service-circle binding prerequisite | 🟨 | code | DBA `ce3d7ec` on `codex/p2pmfa-service-binding-checkpoint` adds exact service-account/circle management consent, atomic retained bindings, a separately quoted initial fee, mandatory uncached circle decisions, original-operator status and owner-visible announced release. Unit tests cover full-day release, restart, late alarms, cancellation, failed notices, disclosure loss, identity replacement and history capacity; four Chromium circle tests pass. The pinned local service runner covers the actual verifier/Worker protocol and old ungated grants (`docs/phase2-integration.md`). Not deployed. HashBin adoption for publishing/retention is built separately below; the app screen and local joined browser acceptance are built above; production remains. |
| S4 account-owned publishing circle | 🟨 | code | Local-only HashBin barrier on `codex/p2pmfa-binding-setup` (`d66e7a8`) saves the original DBA issuer/account/binding before activation. All publishing/retention credentials meet it, including native keys, OAuth, DBA sessions and older ungated grants. Only fresh original-account circle decisions authorize exact operations; legacy/internal publishing paths refuse. Activation/status recovery, failed writes, cold state, stale admission, relinking and serialized move/restore guards are covered by HashBin unit tests (`docs/account-circle-binding.md` in that branch). Joined four-Worker checks pass for real native keys/OAuth/sessions, older ungated writing/retention grants, quorum/wait, exact receipts and announced release/cancellation; the existing Chromium flows pass alongside them. Actual app/frame setup and release-review browser acceptance passes locally. Not deployed; production and real-device acceptance remain. |
| S4 automatic circle policy verification | 🟨 | code | Exact-gate aggregate policy adapter and strict combined permission checks built, with a frame 1.3 destination exception and server-enforced one-cent monthly policy-read cap on DBA branch `codex/p2pmfa-frame-circle-policy` (89c869e). Inactive, pending, changed, stale, unavailable and insufficient circles fail closed. The practice page replaces manual confirmation with automatic connection/pre-dispatch checks, durable original DBA-account/policy pinning, and uncached verification. Changed/pending/insufficient policy, failed writes, stops, consent/gate edits, hide and navigation prevent new dispatch. Read-only recovery still works without a current circle. Browser and real four-Worker acceptance cover the flow. Not deployed. |
| S4 HashBin practice publishing | 🟨 | code/ops | Explicit own-account consent, fixed invented public bytes, DBA frame permission inspection (chosen gate, per-grant minimum wait, deny timeout, no owner alternative/reuse, one use and one-cent cap), durable pre-dispatch uncertainty, matching receipt plus raw-byte readback, and read-only lost-success recovery built (`docs/practice-publishing.md`). Intent snapshots, strict JSON replies, byte-order-mark tampering rejection and abort fences cover receipt verification. CID-bound raw uploads, one-CID returned permissions and reconnect-on-new-bytes are built. Operation-bound write/read grants, durable original-account pinning, single-dispatch service claims, separately connected receipt recovery and offline original-charge proofs are built. The pinned service prerequisite `c3d8fc7` is pushed on `codex/p2pmfa-upload-operations`; production merge/deploy remains. Switching DBA audience disables local background registrations for review. File-byte binding is limited to this credential path; guaranteed completion after interrupted dispatch and production account-wide acceptance remain. Encrypted response-note publishing now has a separate consented flow. The local-only account-circle checkpoint closes alternate publishing/retention paths. Uncertain service claims never become runnable again; capacity fails closed at one hundred permanent records per account. |
| S2 background browser alerts | 🟨 | code/ops | Separate permission/price review, device-owned endpoint registration plus readback, IDB v4 worker binding, authenticated encrypted inbox/replay commit, generic notifications, local stop/unsubscribe and readback-confirmed provider removal built (`docs/background-alerts.md`). Actual worker push events are tested; native OS notification API is stubbed in this headless runtime. Push-vendor/phone delivery, SubEtha deployment and staged reach remain. |
| S2 Cronly provider adapter | 🟨 | code | Explicit own-account encrypted practice reminders at `#/reminders`, with scoped DBA frame sign-in, pinned account/job, independently matched job/action fingerprint, scheduling/execution/cancellation price review, durable pre-dispatch uncertainty, keyed read-only lost-reply recovery, original-receipt status checks and readback-confirmed cancellation (`docs/reminders.md`). Verified paired routes only; ten-minute message expiry after the due time. Concurrent claims, failed writes, stale results, changed account/pair/definition, cross-tab stop and clock rollback covered. Four pinned Workers verify scoped setup, encrypted JSON template, alarm/queue and paired receipt. Not deployed; production prerequisites and real-device acceptance remain. |
| Phase 2 joined service API checkpoint | ✅ | code | `npm run test:phase2` checks four pinned local Workers: a real HashBin upload through a circle-gated DBA grant, no publishing charge or stored file before quorum/wait, rejection of older ungated and owner-alternative grants under audience policy, fresh-request veto and refusal to reuse an approval. Also covers the app’s one-cent/one-use practice adapter with per-grant wait, normal receipt/raw-byte verification, lost-success recovery and subsequent download-rate-limit uncertainty without repeat charges; exact operation write/read grants, parameter-bound helper invitations and legacy/other-operation refusal; strict adapter receipts, non-mutating Cronly lost-reply recovery, replay/cancellation, a broker-scoped encrypted SubEtha practice alert opened by a second account (wrong-key, reflection and replay rejection), and delayed removal announcements. Also checks DBA persistent attachment consent and real HashBin account binding, native-key/OAuth/session bypass refusal, older ungated publishing/retention quorum/wait, original-account status and announced release/cancellation. Local account enforcement is verified; production HashBin account binding, other app browser acceptance and human reach remain (`docs/phase2-integration.md`). Separate pinned-service CI workflow. |
| S2/S3/S4 circle alerts, side-channel checks and approvals/waits | 🟨 | code | Cronly one-shots built on `codex/p2pmfa-one-shots` (2635ca3). DBA waits, consented circle roster, announced 24-hour weakening, dashboard and recovery checks are included in the pinned `codex/p2pmfa-service-binding-checkpoint` branch. Exact-gate aggregate policy reads add authoritative server-time quorum/wait, authority/disclosure counts and pending-change timing without roster or action powers; full unit and joined checks cover boundaries. The app now verifies aggregate circle policy automatically for practice publishing, without reading the private roster. Local joined API checkpoint includes encrypted S2 alerts; durable local mailboxes are built separately. App consent, explicit SubEtha transport and practice-bound routes are built. Signed A4 checks and limited HashBin practice publishing through DBA are joined. Local account-binding screen/frame browser acceptance is also built. Text/call escalation, production account binding and real-device acceptance remain. |
| Exit: circle reached within two minutes; waits and approver removal enforced | ⬜ | code/ops | Staged acceptance after real integration; D3, D5 and D9 accepted. |
| A1 offline circle vouching for remote pairs (`remote-vouched`) | ✅ | code | Offline HKDF/HMAC-SHA256 vouch requests and tokens (`spec/vouch-v1.md`, `app/js/core/vouch.js`, independent Python reference and shared vectors). Only in-person pairs can issue or verify vouches; mismatched pair IDs or duplicate roles fail closed to expose a MITM. Verified vouches upgrade a remote pair to `remote-vouched` naming the voucher, without sharing pair secrets or replacing in-person pairing (`#/vouch`, `#/p/<id>/vouch`). Covered by unit and three-browser offline e2e tests; not deployed yet. |
| S2 reminder storage receipt checks | 🟨 | code | Saved reminders link to separately consented, read-only SubEtha checks through the original verified sending route. Exact deterministic identity, ciphertext, topic, times and browser-only route are independently matched. Durable claims, missing-read uncertainty, previous-proof retention, concurrent-check fencing, failed writes, pair deletion, stop and session-disconnect suppression are covered. Both screens show saved proof offline. This proves service storage, not a human read. Not deployed; production and real-device acceptance remain. |

## Later phases

Phases 3–6 remain in master plan §10. Phase 2 online enforcement must be built and tested
before dependent protection is claimed.

| Item | State | Owner | Notes |
|------|-------|-------|-------|
| A5 relationship-knowledge prompts (Phase 3) | ✅ | code | Private single-use question cues stored per pair on this device (`#/p/<id>/prompts`) with improvised-question coaching. Never acts as a sole gate for risky requests; wrong answers lead calmly to rotating words or slow-down. |
| S7 / A9 red-flag checker and text review (Phase 3, rules-first) | ✅ | code | Offline checklist, pasted-text rules checker and local transcript/chat-log file scanner (`#/red-flags`, `app/js/red-flags.js`), cleared on leave with zero saved or sent text. Flags 10/10 documented scenario scripts (both incrementally and as multi-line transcripts) before their first loss step with 0/15 false alerts on the benign family set (`docs/red-flags-eval.md`), and escalates signs of completed payment/access sharing straight into S5 get-help steps. Optional model, screenshot OCR and guarded-line automation (S8/S9 cronly jobs) remain future work. |
| Procedures pack v2 (P7, P9–P11), H2 recovery sheet and A10 advisory liveness playbook | ✅ | code | Static zero-script public pages and printable recovery sheet added to `site/` (`pairing-and-drills`, `split-custody`, `less-to-work-with`, `after-an-incident`, `liveness-checks`, `print/recovery-sheet`). Mobile layout and disclosure checks pass; not deployed yet. |
| Off-the-shelf tokens and physical triggers (Phase 3, H3–H6, H8) | ✅ | code | Offline `#/tokens` screen generates slow-down and per-pair NFC tag URLs/QR codes with optional Web NFC writing (`NDEFReader`) and manual copy fallback, adds FIDO2 roaming security-key unlock (`cross-platform` CTAP2 in `device-unlock.js` and `#/unlock-settings`), and guides display cards, physical slow-down buttons and landline allow-list blockers (`site/procedures/helpful-devices.html`). Chromium virtual USB key and Web NFC tests pass; real-hardware checks remain. |
| S8 guarded line on your own Twilio account (Phase 4) | 🟨 | code/ops | Twilio Functions + Sync in `guarded-line/`, no P2PMFA server. Announcement on every call, spoken screening of unknown callers, owner whisper with warnings, live two-sided text transcription checked by the app's bundled rules, caller hold with private owner warning, one-time circle calls and optional token-protected transcript export for S9 review (`docs/guarded-line.md`). Fails closed on bad settings; signed webhooks; Sync revisions prevent repeated actions. 13 tests against an in-memory Twilio stand-in. Offline app setup screen `#/guarded-line` builds the `.env` with the same shared checks (`app/js/guarded-line-config.js`), optional export password generated on the device; nothing saved or sent. No real call placed yet; Phase 4 exit is an owner check. Hosted version waits for legal review. |
| S10 speakerphone listener with H7 (Phase 4) | 🟨 | code/ops | `#/listen` announces itself before starting, runs speech recognition only with the browser's on-device setting (fails closed otherwise, with typed-line fallback), and checks each line with the S7/S9 rules in memory, cleared on leave (`docs/listener.md`). Disclosure check now flags any speech recognition use. Unit and stand-in-recognizer browser tests pass; real speakerphone checks remain (`docs/owner-checks.md`). Not deployed. |
| S12 payment-change check (Phase 6) | ✅ | code | Offline `#/payment-change` screen (`app/js/payment-change.js`): what changed, how it arrived, where the call-back number came from, the call-back result, an independent second person for large transfers and unusual payment methods, and pressure signs (secrecy, hurry, skip requests, new-contact-only). Any gap gives a calm "do not pay to the new details yet" with next steps; never a verdict about the requester. Answers stay in screen memory and clear on leave; a plain record is made only when the person saves or prints it. Linked from home and the public at-work page. Unit and offline Chromium tests; not deployed. |
| S12 customer–banker and colleague pairs (Phase 6) | ✅ | code | A pair can be labelled family/friend, work colleague, banker/advisor or customer/client in its details (`app/js/relations.js`). The label is local only and changes advice, never codes, checks or trust: work pairs get the call-back/two-person rule and a payment-change link; customers learn what a real banker never asks; bankers are told to prove first. Old pairs default to family/friend. Unit and two-browser offline tests; not deployed. Institution pairing and the meeting check have their own rows; platform meeting plug-ins remain. |
| Institution pairing: office device (Phase 6) | ✅ | code | Profile `spec/institution-v1.md` (no new cryptography). Customers label a pair "My bank or a company I use" and are told any real staff member can say the words. `#/office` makes a premises-only office device: staff type their name per tab before any check screen, every check and every showing of the office's words is logged with that name, and a relayed special question asks "Did someone at *office* contact *customer* about money today?" before any words; "No" reads nothing and says to call back on the file number. Plain-text log copy on request; honest that typed names are not proof. Disclosure `disclosures/office.json`. Unit and two-browser offline Chromium tests; not deployed. An HSM-backed institution service and branch usability tests remain. |
| S12 meeting check (Phase 6) | 🟨 | code/ops | Offline `#/meeting` (`app/js/meeting.js`): pick the paired people in a work meeting who are asking for something (work relations listed first, at most 12), choose money, code or other, then each gets their own special question to send privately, never aloud in the meeting. Each answer is recorded in that pair's history (with the staff name on an office device). Any failed or missing answer says to act on nothing and call back on a known number; never a verdict. Unit and three-browser offline Chromium tests; not deployed. A plug-in inside meeting platforms (Zoom, Teams, Meet) needs their app registration and review: ops. |
| A13 duress signal: abuse analysis | ❓ | owner | `docs/abuse-analysis-duress.md` (2026-12-05) finds the planned covert, circle-alerting variant would alert a controlling relative, lie to the verifier and weaken every code. Recommends no covert variant, a no-software duress-phrase procedure first, and at most an "open duress" result shown honestly on the verifier's screen. Nothing built; D6 decision pending. |
| Standards-track protocol write-up (Phase 6) | 🟨 | code/owner | `spec/draft-p2pmfa-word-checks-00.md`: kramdown-rfc Internet-Draft restating protocol v0 (pairing, codes, challenges, ratchet, paper grid) with BCP 14 requirements, UI requirements, security and privacy considerations and an Appendix A vector excerpt. `tests/unit/draft-vectors.test.js` checks every quoted vector, the word-list hash and that every v0 label appears. Not submitted; submission and stream choice wait for external review (D8). |
| P12 business procedures (Phase 6) | ✅ | code | Static zero-script page `site/procedures/at-work.html`: call back on payment changes using details from before the request, dual approval on large transfers, no exceptions for senior staff, office printout. Mobile layout check passes; not deployed. Office device, institution pairing and the offline meeting check are built (rows above); platform meeting plug-ins remain. |

## Requests from other apps: Fragment Kit

Requested 2026-12-06; plan [`todo/fragment_kit_links.md`](todo/fragment_kit_links.md). Nothing built.

| Item | State | Owner | Notes |
|------|-------|-------|-------|
| FK1 inbound `#/check` for a shared link's CID | ⬜ | code | Request-bound check with the CID; the user picks the pair; never asks for a code because of a link |
| FK2 signed links (`spec/link-v1.md`, `#/sign-link`, `#/verify-link`) | ⬜ | code | One pair and direction, binds the CID and expiry; token back to the opener at a shown origin, or copied; results stay on app.p2pmfa.org |

## Open owner decisions

See master plan §12. Taken as proposed so far: D2 (MIT), D3 (free local core; metered
services at cost through users' accounts), D5 (no accounts in Phase 1), D6 (duress deferred; abuse analysis now written for review),
and D9 (sibling enhancement plans added and pushed).
Delayed weakening accepted 2026-12-02: automatic after an announced 24-hour wait, without
old-circle approval; disclosure stops immediately. An authenticated DBA dashboard device may start
the full 24-hour exit without fresh sign-in (accepted 2026-12-02). Runtime implementation in sibling repos
is authorized; their production merges/deployments are pending.
D4 confirmed 2026-12-02 (all three registered; split as §9). D7 taken as proposed 2026-12-03 (bring-your-own Twilio, US first, always announced; hosted only after legal review). Still open: D1 (Signet), D8.
Instructions for the owner-run device, usability, relay and external-review work:
[`docs/owner-checks.md`](docs/owner-checks.md). No live test or external review is claimed yet.
