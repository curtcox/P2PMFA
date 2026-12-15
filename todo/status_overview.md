# P2PMFA: status overview

The "Overall" summary from STATUS.md, moved verbatim on 2026-12-12 when status moved to
[TASKS.md](../TASKS.md). It describes the state as of 2026-12-08; TASKS.md is current.

- **Overall:** Phase 0 and Phase 1 code is built and tested. Domains confirmed (D4). First
  deploy done 2026-12-02 by hand: app.p2pmfa.org, p2pmfa.org, and .com/.net redirects are live.
  Device unlock, local limits checkup and response runbook deployed 2026-12-02; follow-up
  e54dc24 fixes live code rotation and late camera cleanup. Its CI and production checks pass.
  Encrypted response-note export, offline opening and the local disclosure panel are built;
  not deployed yet. Optional SubEtha setup now supports explicit consent and DBA device sign-in;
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
  sending routes with separate consent, DBA connection, sending and read-only recovery.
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
  inbox reads deduplicate. These signed checks use locally approved DBA devices; production and human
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
  Keys never enter the publication record or requests. Actual screen/frame acceptance now covers bound-account publishing, server quorum/wait, lost success, fresh read-only recovery and offline opening. Short files only; not deployed.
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
  CI deploys are enabled for pushes to main after verification (`docs/deploy.md`). Phase 1's exit tests with real phones and with people over 65 are owner work.
