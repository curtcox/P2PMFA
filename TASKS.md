# P2PMFA: work

The work list for this repository, in [Tasklines](https://github.com/curtcox/todo/blob/v0.1.0/docs/formats/tasklines.md):
the only source of truth for project status. If another document disagrees with it, this file wins.
Agents: see "Work tracking" in [AGENTS.md](AGENTS.md).

- **Last updated:** 2026-12-20
- **Production update:** CI deployed all three P2PMFA Workers from `3b0895e9` on 2026-12-08.
  All 129 public app/site static files match the committed source byte-for-byte. Live headers,
  cached assets, procedure/print pages, test exclusions and redirects pass independent verification.
  This publishes the app/site code described below, including earlier "not deployed" build
  checkpoints. Later pushes to `main` deploy after CI passes.
- **Sibling services:** on 2026-12-16 the commits in `scripts/phase2-revisions.json` were each
  repository's `main` and its own deploy workflow had succeeded for them. Trying the online
  features there with real accounts and phones is `^online-production`.
- **Overall (2026-12-08):** [todo/status_overview.md](todo/status_overview.md).

Design: [`todo/master_plan.md`](todo/master_plan.md). Protocol: [`spec/protocol-v0.md`](spec/protocol-v0.md).
Rows with an ID in their item keep it as their name (`^A2`, `^FK1`); others are named from their
item. Long rows' notes are in [todo/status_notes.md](todo/status_notes.md).

- @curt Owner can:decide,review,release,secrets,ops,legal
- @claude Coding agent can:js,python,css,tests,docs
- @dba devicebasedauth.org, in ../device-based-auth
- @hashbin hashbin.org, in ../hashbin.org
- @cronly cronly.org, in ../cronly
- @subetha subetha.us, in ../subetha

## Phase 0: foundations

- [x] Repo skeleton (AGENTS, STATUS, spec, app, site, docs, CI, file-size check, pre-push hook) ^repo-skeleton-agents
  `.github/workflows/ci.yml`
- [x] Threat model and scenario scripts ^threat-model-scenario
  `docs/threat-model.md`, `docs/scenarios/` (10 scripts)
- [x] Procedures pack v1 (P1–P4, P8) and printables ^procedures-pack-v1
  Live at https://p2pmfa.org (2026-12-02).
- [x] Protocol spec v0 for A1–A3 (+A8 ratchet, H2 grid) with vectors ^protocol-spec-v0
  Python reference and WebCrypto agree on every vector (`npm run vectors`, `npm test`).
  Exit criterion "two independent implementations" met.
- [x] Disclosure statement format and CI check ^disclosure-statement-format
  `disclosures/`, `npm run check:disclosures`; the app shows its statement word for word.
- [/] Spike: web key storage ^spike-web-key needs:ops who:curt #external
  `docs/spikes/web-key-storage.md`.
  Desktop engines done; iOS and Android devices pending.
- [x] Spike: X25519 and word codes in browsers ^spike-x25519-word
  WebCrypto X25519 in Chromium, WebKit, Node 22.
- [x] Spike: CPace ^spike-cpace
  `docs/spikes/cpace.md`: no audited library; A6 stays out of the core.
- [ ] External review of the spec ^D8 needs:decide who:curt
  D8.
  Questions listed in spec §8.
  Owner 2026-12-16 (asked in session): outside security reviews are deferred; the app stays in beta and the Internet-Draft stays unsubmitted

## Phase 1: ID app (`app/`)

- [x] A1 in-person pairing by QR with commitment and confirmation words ^a1-person-pairing
  Text fallback marks the pair "remote" (lower trust).
- [x] A2 per-pair, per-direction rotating word codes ^A2
  5-minute windows, ±1 window accepted; live window-transition regression test covers the screen timer.
- [x] A3 request-bound challenge, kind shown to the prover first ^A3
  Relay scenario covered in e2e.
- [x] A8 non-extractable key storage, refresh-together ratchet, one-step undo ^A8
  Automatic ratchet needs a network channel (Phase 2).
- [x] Trust levels, drill mode with history, calm slow-down screen ^trust-levels-drill
- [x] H2 paper code grid (print, check, give, used cells) ^H2
- [x] Offline: service worker, no network after load ^offline-service-worker
  e2e asserts no outside requests; Chromium reloads offline.
- [x] WebKit e2e ^webkit-e2e
  All e2e tests pass in CI on Linux WebKit.
  Playwright's macOS WebKit build crashes storing CryptoKeys, so it is skipped locally on macOS (spike doc).
- [/] Device unlock before showing codes (A8, stolen phone) ^device-unlock-before
  Optional WebAuthn platform gate with required user verification; offline Chromium virtual-authenticator test passes.
  Real-phone checks in `docs/owner-checks.md` pending.
  UI lock, not encryption of stored keys.
  - [ ] Owner's steps (see notes) needs:ops who:curt #external
- [ ] Exit: two real phones in airplane mode pair and verify both ways ^exit-two-real needs:ops who:curt #external
  Needs a deployed HTTPS origin and two phones.
- [ ] Exit: five people over 65 complete a check in < 30 s ^exit-five-people needs:decide who:curt
  Usability session.
- [x] Deploy: app.p2pmfa.org, p2pmfa.org, .com/.net redirects ^deploy-app-p2pmfa
  CI deployed `3b0895e9` on 2026-12-08 with both Cloudflare secrets and `P2PMFA_DEPLOY_ENABLED=true`.
  All 129 public static files match the commit; live headers, all 107 cached assets, 17 procedure/print pages, test exclusions and five redirects pass.
  The verifier now accepts Cloudflare's exact same-origin `/index.html` to `/` redirect, with regression tests rejecting other destinations and repeated redirects.
  Future main pushes deploy after CI passes (`docs/deploy.md`).
- [/] Publish builds by hash on hashbin (§8) ^publish-builds-hash
  Deterministic committed-source archive, per-file SHA-256 manifest and independent byte-for-byte rebuild check built.
  CI saves verified artifacts; optional pinned DBA Actions publish with signed workload provenance (`docs/releases.md`).
  Owner must configure a linked-account trust policy via `P2PMFA_HASHBIN_POLICY`; no HashBin build published yet.
  - [ ] Owner's steps (see notes) needs:ops who:curt #external
- [x] Stop late screens drawing over newer ones; retry failed pairing keys ^late-screens who:claude done:2026-12-15
  Found in CI's WebKit traces. The router waits for the previous screen before opening the next (tests/e2e/navigation.spec.js). Pairing says "update this browser" only for NotSupportedError and retries other key errors (tests/unit/pairing-keys.test.js).
  Measured in CI: Playwright's Linux WebKit 26.0 fails about 1 X25519 key generation in 210 with OperationError (38 of 8,000). Derivation and export never failed. Safari on a phone was not measured.

## Phase 2: slow down, circle, limits

- [/] S4 HashBin account-circle app setup and release review ^s4-hashbin-account
  Full row: [todo/status_notes.md](todo/status_notes.md).
  - [ ] Owner's steps (see notes) needs:ops who:curt #external
- [x] S4 HashBin setup-draft handoff acceptance ^s4-hashbin-setup
  The same focused/full browser commands now start at the actual HashBin handoff page: visible own-account local sign-in, exact public draft/price, reload/reprepare identity, preview clearing, real JSON download and both paste/file imports into one local record.
  Preparation/restoration/download leave balances, uploads and service attachments unchanged; the original draft restores after activation.
  Static redirects resolve locally and the fixed app link maps only its navigation to loopback; response bodies and API receipts remain real (`docs/account-circle.md`).
  Production sign-in, deployment and real devices remain.
- [x] P5 limits checkup ^P5
  Seven provider-guidance topics, saved local choices, printable public checklist.
  No bank settings are changed by this app.
- [/] S5/P6 golden-hour runbook ^s5-p6-golden
  Offline steps, payment-method guidance, private timeline and explicit unencrypted file/print export built.
  Official US guidance linked.
  Encrypted HashBin publishing is built separately below; production remains.
  - [ ] Owner's steps (see notes) needs:ops who:curt #external
- [/] S5 encrypted HashBin publishing ^s5-encrypted-hashbin
  Full row: [todo/status_notes.md](todo/status_notes.md).
  - [ ] Owner's steps (see notes) needs:ops who:curt #external
- [x] S5 encrypted response-note export and opening ^s5-encrypted-response
  Separate AES-256-GCM bundle and secret key files, offline recipient screen with no setup required, independent Python reader and shared vectors (`spec/evidence-v1.md`).
  Cross-device browser tests cover tampering, wrong keys, file limits and late-result cleanup.
  WebKit file tests block network requests because its offline switch blocks local file reads too.
  Original notes stay local and unencrypted.
  Real-phone checks (`docs/owner-checks.md`) remain; encrypted HashBin publishing is built separately below.
- [x] D9 sibling dependency plans ^D9
  DBA `todo/p2pmfa_circle.md` (B19), Cronly `todo/one_shot_runs.md` (B5), SubEtha `docs/p2pmfa-dependencies.md`; committed and pushed in each repository.
  Built, merged to each repository's `main` and deployed (checked 2026-12-15).
- [x] S6 disclosure panel foundation ^S6 done:2026-12-15
  Offline panel generated from reviewed feature statements, expandable privacy details, persistent stop control, cross-tab abort guard and bounded local request journal built (`docs/sharing.md`).
  Local features remain on-device.
  Circle alerts now have a separately consented own-account setup.
  Synthetic-adapter regressions cover consent, concurrent stop/grant races and journal failures; Chromium and Linux WebKit checks cover offline access, upgrade from database v1, concurrent history writes and blocked upgrades.
  SubEtha consent and manual foreground transport are joined.
  Built and deployed; joined checks pass against the deployed service versions. Production and phone use: ^online-production.
- [x] S2 offline slow-down button and screen ^s2-offline-slow
  One-tap `#/slow-down` screen works offline (including before setup) with spoken hang-up script, persistent 10-minute local reminder timer, calm checklist, pair-check shortcuts and response link.
  Clearly states no one is alerted automatically and no bank payment is paused.
- [x] S2 short callback request flow ^s2-short-callback done:2026-12-15
  Slow-down and pair pages link to a short callback screen for verified sending routes only.
  Separate consent/connect/send steps, DBA sign-in that asks for at most ten cents per group, one ten-minute durable intent per route, callback-only readback recovery and offline saved receipt display.
  Two-tab publication, stop, policy/key changes, immediate navigation disconnect and hidden-page cleanup covered (`docs/callbacks.md`).
  No automatic texts/calls or wait changes.
  Built and deployed; joined checks pass against the deployed service versions. Production and phone use: ^online-production.
- [x] S2 short saved-alert inbox ^s2-short-saved done:2026-12-15
  Home/pair links and background notification clicks open a local inbox with unread metadata, explicit authenticated opening and guarded read marks, practice labels, not-me warnings, dismissal with retained replay protection, expiry and immediate hide/navigation clearing (`docs/saved-inbox.md`).
  Works offline and after stop; sends no acknowledgement or provider request.
  Notification routing retains device unlock.
  Built and deployed; joined checks pass against the deployed service versions. Production and phone use: ^online-production.
- [x] S2 short incoming-alert checks ^s2-short-incoming done:2026-12-15
  Saved inbox/pair links offer a short reconnect/check page for verified receiving routes.
  Separate consent/connect/read actions, DBA sign-in that asks for subscribe-only on the exact topic with a ten-cent cap; a saved approval that covers the route is reused (accepted 2026-12-15) and one that does not is refused.
  Reads authenticate and save messages without displaying contents, publishing, acknowledging or enabling push.
  Partial batches and navigation/hide/stop cancellation covered (`docs/receiving.md`).
  Built and deployed; joined checks pass against the deployed service versions. Production and phone use: ^online-production.
- [x] A4 short signed-check page ^a4-short-signed done:2026-12-15
  Pair and opened-inbox links offer saved questions, answers and receipts offline, plus separately consented DBA connection to verified sending routes.
  Explicit practice/real questions, pending-intent sharing, uncertain Yes correction to not-me and exact-message read-only recovery; expiry, concurrent tabs, navigation/hide/stop, policy/key changes and narrow ten-cent DBA grants covered (`docs/side-channel-checks.md`).
  Incoming checks remain a separate explicit receiving action.
  Signed answers do not approve protected actions or skip waits.
  Built and deployed; joined checks pass against the deployed service versions. Production and phone use: ^online-production.
- [x] S2/A4 joined browser/service checkpoint ^s2-a4-joined
  Full row: [todo/status_notes.md](todo/status_notes.md).
- [x] S2 encrypted circle-alert format ^s2-encrypted-circle
  Per-pair, per-direction HKDF/AES-GCM envelopes, fixed-size payloads, short expiry and required atomic replay-claim callback.
  WebCrypto and independent Python agree on shared vectors; isolated offline exchange passes in Chromium and macOS WebKit (`spec/circle-alert-v1.md`).
  Optional foreground SubEtha transport uses separate consent.
  A4 signature/presence checks remain.
- [x] S2 durable encrypted inbox ^s2-durable-inbox
  Database v3 preserves prior local data.
  Ciphertext and replay markers commit atomically, unread content survives tab closure, and dismissal/rebinding retain live replay protection.
  Bounded stores, strict write durability, clock rollback and late-close/wipe guards (`docs/alert-mailboxes.md`).
  Optional receiver setup verifies an encrypted practice and reads only on explicit taps.
- [x] S2 durable encrypted outbox ^s2-durable-outbox
  One exact envelope per stable intent id, atomic attempt claims, crash/restart uncertainty, token-fenced reconciliation storage and no automatic retry.
  Stops revoke old bindings and cancel unsent work across tabs while local inbox content remains readable.
  Pair deletion/epoch changes atomically retire mailboxes; renaming preserves them.
  Browser-process restart, capacity, concurrent tabs and aborted writes covered (`docs/alert-mailboxes.md`).
  SubEtha dispatch/readback is joined locally; real provider contracts are checked separately.
  Explicit own-account setup and practice-bound subscriptions are joined; background browser delivery is separately consented; no text/call escalation.
- [x] S2 SubEtha provider adapter ^s2-subetha-provider done:2026-12-15
  Adapter with fixed destinations, per-request sharing guard, abort/size/time bounds, account pinning, exact POST plus stored-message receipt checks and bounded reader polling (`docs/providers.md`).
  All inbox reads enforce topic and batch bounds; encrypted publication bytes and idempotency identity stay fixed across awaits.
  Joined to durable local mailboxes in `app/js/alert-dispatch.js` (dispatch-before-confirm, reload reconciliation, cross-tab stop fencing and deduplicated inbox receipt).
  Explicit foreground own-account setup is built.
  Built and deployed; joined checks pass against the deployed service versions. Production and phone use: ^online-production.
- [x] DBA device sign-in foundation ^dba-device-sign done:2026-12-15
  Pinned v1.2 signing-frame client and credential-free HTTP boundary built with exact-origin/release checks, visible approval, response bounds and abort handling.
  Explicit sign-in UI and signed SubEtha transport are joined.
  The pinned browser checkpoint now uses the actual immutable frame and local approval page, exact route/action/ten-cent grants, persisted reconnect and owner dashboard revocation after real status-list publication.
  Local verifier caching is disabled.
  SubEtha's scoped policy read support is on its `main` (`3f88af5`).
  Built and deployed; joined checks pass against the deployed service versions. Production and phone use: ^online-production.
- [x] S2 verified subscription setup ^s2-verified-subscription done:2026-12-15
  Read-only private-topic checks and immutable local provider binding built.
  Enforces one reader, poll-only delivery, short retention, bounded cost and direction from the saved pair role.
  Explicit consent, DBA sign-in, trusted topic comparison, encrypted receiver practice, sender human confirmation and immutable pair/topic binding are joined (`docs/online-alert-setup.md`).
  Restart, lost-reply, stop/late-result, policy/account change, wrong-key/reflection, hidden-page and proof-expiry regressions pass.
  Receiver-owned inboxes support separate background permission and DBA sign-in.
  Built and deployed; joined checks pass against the deployed service versions. Production and phone use: ^online-production.
- [x] A4 signed presence format ^a4-signed-presence done:2026-12-15
  Draft separate ECDSA P-256 signatures inside fixed-size per-pair AES-GCM envelopes; authenticated signing-key offers, explicit pinning contract, request/reply digest binding and short expiry built with independent Python/WebCrypto vectors (`spec/presence-v1.md`).
  Explicit signing-key comparison, durable two-way questions/answers, replay protection, expiry/no-answer and not-me precedence are joined to foreground and worker inboxes.
  Chromium key setup and late-key-change checks pass.
  No identity reply acts as a DBA approval.
  Built and deployed; joined checks pass against the deployed service versions. Production and phone use: ^online-production.
- [x] S4 persistent service-circle binding prerequisite ^s4-persistent-service done:2026-12-15
  DBA `ce3d7ec`, now on its `main`, adds exact service-account/circle management consent, atomic retained bindings, a separately quoted initial fee, mandatory uncached circle decisions, original-operator status and owner-visible announced release.
  Unit tests cover full-day release, restart, late alarms, cancellation, failed notices, disclosure loss, identity replacement and history capacity; four Chromium circle tests pass.
  The pinned local service runner covers the actual verifier/Worker protocol and old ungated grants (`docs/phase2-integration.md`).
  HashBin adoption for publishing/retention is built separately below; the app screen and local joined browser acceptance are built above.
  Built and deployed; joined checks pass against the deployed service versions. Production and phone use: ^online-production.
- [x] S4 account-owned publishing circle ^s4-account-owned done:2026-12-15
  HashBin's barrier (`d66e7a8`, now on its `main`) saves the original DBA issuer/account/binding before activation.
  All publishing/retention credentials meet it, including native keys, OAuth, DBA sessions and older ungated grants.
  Only fresh original-account circle decisions authorize exact operations; legacy/internal publishing paths refuse.
  Activation/status recovery, failed writes, cold state, stale admission, relinking and serialized move/restore guards are covered by HashBin unit tests (its `docs/account-circle-binding.md`).
  Joined local Worker checks pass for real native keys/OAuth/sessions, older ungated writing/retention grants, quorum/wait, exact receipts and announced release/cancellation; the existing Chromium flows pass alongside them.
  Actual app/frame setup and release-review browser acceptance passes locally.
  Built and deployed; joined checks pass against the deployed service versions. Production and phone use: ^online-production.
- [x] S4 automatic circle policy verification ^s4-automatic-circle done:2026-12-15
  Exact-gate aggregate policy adapter and strict combined permission checks built, with a frame 1.3 destination exception and server-enforced one-cent monthly policy-read cap in DBA `89c869e`, now on its `main`.
  Inactive, pending, changed, stale, unavailable and insufficient circles fail closed.
  The practice page replaces manual confirmation with automatic connection/pre-dispatch checks, durable original DBA-account/policy pinning, and uncached verification.
  Changed/pending/insufficient policy, failed writes, stops, consent/gate edits, hide and navigation prevent new dispatch.
  Read-only recovery still works without a current circle.
  Browser and real local Worker acceptance cover the flow.
  Built and deployed; joined checks pass against the deployed service versions. Production and phone use: ^online-production.
- [/] S4 HashBin practice publishing ^s4-hashbin-practice
  Full row: [todo/status_notes.md](todo/status_notes.md).
  - [ ] Owner's steps (see notes) needs:ops who:curt #external
- [/] S2 background browser alerts ^s2-background-browser
  Separate permission/price review, device-owned endpoint registration plus readback, IDB v4 worker binding, authenticated encrypted inbox/replay commit, generic notifications, local stop/unsubscribe and readback-confirmed provider removal built (`docs/background-alerts.md`).
  Actual worker push events are tested; native OS notification API is stubbed in this headless runtime.
  Push-vendor/phone delivery and staged reach remain.
  - [ ] Owner's steps (see notes) needs:ops who:curt #external
- [x] S2 Cronly provider adapter ^s2-cronly-provider done:2026-12-15
  Explicit own-account encrypted practice reminders at `#/reminders`, with scoped DBA frame sign-in, pinned account/job, independently matched job/action fingerprint, scheduling/execution/cancellation price review, durable pre-dispatch uncertainty, keyed read-only lost-reply recovery, original-receipt status checks and readback-confirmed cancellation (`docs/reminders.md`).
  Verified paired routes only; ten-minute message expiry after the due time.
  Concurrent claims, failed writes, stale results, changed account/pair/definition, cross-tab stop and clock rollback covered.
  The pinned local Workers verify scoped setup, encrypted JSON template, alarm/queue and paired receipt.
  Built and deployed; joined checks pass against the deployed service versions. Production and phone use: ^online-production.
- [x] Phase 2 joined service API checkpoint ^phase-2-joined
  Full row: [todo/status_notes.md](todo/status_notes.md).
- [x] S2/S3/S4 circle alerts, side-channel checks and approvals/waits ^s2-s3-s4 done:2026-12-15
  Cronly one-shots (2635ca3) are on its `main`.
  DBA waits, consented circle roster, announced 24-hour weakening, dashboard and recovery checks are on its `main`.
  Exact-gate aggregate policy reads add authoritative server-time quorum/wait, authority/disclosure counts and pending-change timing without roster or action powers; full unit and joined checks cover boundaries.
  The app now verifies aggregate circle policy automatically for practice publishing, without reading the private roster.
  Local joined API checkpoint includes encrypted S2 alerts; durable local mailboxes are built separately.
  App consent, explicit SubEtha transport and practice-bound routes are built.
  Signed A4 checks and limited HashBin practice publishing through DBA are joined.
  Local account-binding screen/frame browser acceptance is also built.
  Built and deployed; joined checks pass against the deployed service versions. Production and phone use: ^online-production.
- [ ] Exit: circle reached within two minutes; waits and approver removal enforced ^exit-circle-reached
  Staged acceptance after real integration; D3, D5 and D9 accepted.
  - [ ] Owner's steps (see notes) needs:ops who:curt #external
- [x] A1 offline circle vouching for remote pairs (`remote-vouched`) ^a1-offline-circle
  Offline HKDF/HMAC-SHA256 vouch requests and tokens (`spec/vouch-v1.md`, `app/js/core/vouch.js`, independent Python reference and shared vectors).
  Only in-person pairs can issue or verify vouches; mismatched pair IDs or duplicate roles fail closed to expose a MITM.
  Verified vouches upgrade a remote pair to `remote-vouched` naming the voucher, without sharing pair secrets or replacing in-person pairing (`#/vouch`, `#/p/<id>/vouch`).
  Covered by unit and three-browser offline e2e tests.
- [x] S2 reminder storage receipt checks ^s2-reminder-storage done:2026-12-15
  Saved reminders link to separately consented, read-only SubEtha checks through the original verified sending route.
  Exact deterministic identity, ciphertext, topic, times and browser-only route are independently matched.
  Durable claims, missing-read uncertainty, previous-proof retention, concurrent-check fencing, failed writes, pair deletion, stop and session-disconnect suppression are covered.
  Both screens show saved proof offline.
  This proves service storage, not a human read.
  Built and deployed; joined checks pass against the deployed service versions. Production and phone use: ^online-production.
- [x] Test Phase 2 against the services as deployed now, including tally ^phase2-tally who:claude done:2026-12-15
  The pins in scripts/phase2-revisions.json are from 2026-12-03. The services now keep money in a separate Worker, ../tally, so the local stack needs a fifth Worker before the pins can move.
  Pins moved to the versions deployed 2026-12-15; the stack starts a real local tally and gives each service its own key. npm run test:phase2:browser passes with no app change (docs/phase2-integration.md).
- [ ] Try the online features on production with real accounts and phones ^online-production needs:ops who:curt #external
  Steps: docs/owner-checks.md, "Online features on production". Covers DBA sign-in, alert routes, callback, inbox, incoming and signed checks, reminders, their storage checks and circle policy. Automated checks use local Workers at the deployed versions; no signed-in production request has been made.
  HashBin keeps account-circle setup off in production until its CIRCLE_ACTIVATION variable and DBA_API_KEY secret are set (its TASKS.md lists this).
- [x] Decide whether alerts may escalate to texts or calls ^alert-escalation who:claude done:2026-12-15
  The plan (S2) has live, then push, then SMS, then voice. The app sends none by text or call today, and its topics refuse those transports. It would cost the person money per alert and needs its own consent and disclosure.
  Curt decided 2026-12-15: no texts or calls now. Master plan corrected; revisit after the production and phone checks.
- [x] Refresh Phase 2 sibling pins to 2026-12-16 deployed commits and re-verify ^phase2-revisions-refresh who:claude done:2026-12-16
  Updated scripts/phase2-revisions.json to the 2026-12-16 deployed main commits of dba, hashbin, cronly, subetha and tally; replaced hardcoded 100-microdollar assertion in scripts/phase2-service-binding.mjs with bounded live quote check (DBA lowered bind fee to 67 microdollars under §4.2.2). Full npm run test:phase2:browser passes with no app changes.

## Later phases

Phases 3–6 remain in master plan §10. Phase 2 online enforcement must be built and tested
before dependent protection is claimed.

- [x] A5 relationship-knowledge prompts (Phase 3) ^A5
  Private single-use question cues stored per pair on this device (`#/p/<id>/prompts`) with improvised-question coaching.
  Never acts as a sole gate for risky requests; wrong answers lead calmly to rotating words or slow-down.
- [x] S7 / A9 red-flag checker and text review (Phase 3, rules-first) ^S7
  Offline checklist, pasted-text rules checker and local transcript/chat-log file scanner (`#/red-flags`, `app/js/red-flags.js`), cleared on leave with zero saved or sent text.
  Flags 10/10 documented scenario scripts (both incrementally and as multi-line transcripts) before their first loss step with 0/15 false alerts on the benign family set (`docs/red-flags-eval.md`), and escalates signs of completed payment/access sharing straight into S5 get-help steps.
  Optional model, screenshot OCR and guarded-line automation (S8/S9 cronly jobs) remain future work.
- [x] Procedures pack v2 (P7, P9–P11), H2 recovery sheet and A10 advisory liveness playbook ^procedures-pack-v2
  Static zero-script public pages and printable recovery sheet added to `site/` (`pairing-and-drills`, `split-custody`, `less-to-work-with`, `after-an-incident`, `liveness-checks`, `print/recovery-sheet`).
  Mobile layout and disclosure checks pass.
- [x] Off-the-shelf tokens and physical triggers (Phase 3, H3–H6, H8) ^off-shelf-tokens
  Offline `#/tokens` screen generates slow-down and per-pair NFC tag URLs/QR codes with optional Web NFC writing (`NDEFReader`) and manual copy fallback, adds FIDO2 roaming security-key unlock (`cross-platform` CTAP2 in `device-unlock.js` and `#/unlock-settings`), and guides display cards, physical slow-down buttons and landline allow-list blockers (`site/procedures/helpful-devices.html`).
  Chromium virtual USB key and Web NFC tests pass; real-hardware checks remain.
- [/] S8 guarded line on your own Twilio account (Phase 4) ^S8
  Twilio Functions + Sync in `guarded-line/`, no P2PMFA server.
  Announcement on every call, spoken screening (optional `ASK_FOR_WORDS` challenges callers including saved numbers before ringing, no secrets on Twilio), owner whisper, live two-sided transcription with bundled app rules, caller hold with private warning, one-time circle calls, optional fixed-prompt ElevenLabs screener voice (`/speak`, no caller speech sent), token-protected `/transcript-export` and JSON `/transcript-review` (titles/counts only), and optional H6 `/slowdown-webhook` (10-minute Sync cooldown for PebbleWatchButton/smartwatches).
  Offline `#/guarded-line` builds `.env`. 18 stand-in tests pass; real-call exit is an owner check (`docs/guarded-line.md`).
  Hosted version waits for legal review.
  - [ ] Owner's steps (see notes) needs:ops who:curt #external
- [/] S9 call-log monitor (Phase 4) ^S9
  Offline `#/call-log` (`app/js/call-log-monitor.js`, `docs/call-log-monitor.md`) scans up to 10 transcripts/voicemails/chats in memory, explicitly seeds S5 response notes with file names and warning titles only (never raw quotes), generates offline Cronly review (`/transcript-review`) and P7 check-in templates, and clears on leave.
  Disclosure `disclosures/call-log.json`; unit and offline Chromium tests pass.
  Live Twilio/Cronly run remains an owner check.
  - [ ] Owner's steps (see notes) needs:ops who:curt #external
- [/] S10 speakerphone listener with H7 (Phase 4) ^S10
  `#/listen` announces itself before starting, runs speech recognition only with the browser's on-device setting (fails closed otherwise, with typed-line fallback), and checks each line with the S7/S9 rules in memory, cleared on leave (`docs/listener.md`).
  Disclosure check now flags any speech recognition use.
  Unit and stand-in-recognizer browser tests pass; real speakerphone checks remain (`docs/owner-checks.md`).
  - [ ] Owner's steps (see notes) needs:ops who:curt #external
- [x] S12 payment-change check (Phase 6) ^s12-payment-change
  Offline `#/payment-change` screen (`app/js/payment-change.js`): what changed, how it arrived, where the call-back number came from, the call-back result, an independent second person for large transfers and unusual payment methods, and pressure signs (secrecy, hurry, skip requests, new-contact-only).
  Any gap gives a calm "do not pay to the new details yet" with next steps; never a verdict about the requester.
  Answers stay in screen memory and clear on leave; a plain record is made only when the person saves or prints it.
  Linked from home and the public at-work page.
  Unit and offline Chromium tests.
- [x] S12 customer–banker and colleague pairs (Phase 6) ^s12-customer-banker
  A pair can be labelled family/friend, work colleague, banker/advisor or customer/client in its details (`app/js/relations.js`).
  The label is local only and changes advice, never codes, checks or trust: work pairs get the call-back/two-person rule and a payment-change link; customers learn what a real banker never asks; bankers are told to prove first.
  Old pairs default to family/friend.
  Unit and two-browser offline tests.
  Institution pairing and the meeting check have their own rows; platform meeting plug-ins remain.
- [x] Institution pairing: office device (Phase 6) ^institution-pairing-office
  Profile `spec/institution-v1.md` (no new cryptography).
  Customers label a pair "My bank or a company I use" and are told any real staff member can say the words.
  `#/office` makes a premises-only office device: staff type their name per tab before any check screen, every check and every showing of the office's words is logged with that name, and a relayed special question asks "Did someone at *office* contact *customer* about money today?" before any words; "No" reads nothing and says to call back on the file number.
  Plain-text log copy on request; honest that typed names are not proof.
  Disclosure `disclosures/office.json`.
  Unit and two-browser offline Chromium tests.
  An HSM-backed institution service and branch usability tests remain.
- [/] S12 meeting check (Phase 6) ^s12-meeting-check
  Offline `#/meeting` (`app/js/meeting.js`): pick the paired people in a work meeting who are asking for something (work relations listed first, at most 12), choose money, code or other, then each gets their own special question to send privately, never aloud in the meeting.
  Each answer is recorded in that pair's history (with the staff name on an office device).
  Any failed or missing answer says to act on nothing and call back on a known number; never a verdict.
  Unit and three-browser offline Chromium tests.
  A plug-in inside meeting platforms (Zoom, Teams, Meet) needs their app registration and review: ops.
  - [ ] Owner's steps (see notes) needs:ops who:curt #external
- [x] A13 duress phrase (D6 resolved) ^A13
  Owner decision D6 taken 2026-12-08 (`docs/abuse-analysis-duress.md`): covert/circle-alerting variant rejected; no-software duress-phrase procedure added to `site/procedures/safe-word.html`; master plan §6.2 updated; open-duress app code deferred pending Phase 1 user evidence.
- [/] Standards-track protocol write-up (Phase 6) ^standards-track-protocol
  `spec/draft-p2pmfa-word-checks-00.md`: kramdown-rfc Internet-Draft restating protocol v0 (pairing, codes, challenges, ratchet, paper grid) with BCP 14 requirements, UI requirements, security and privacy considerations and an Appendix A vector excerpt.
  `tests/unit/draft-vectors.test.js` checks every quoted vector, the word-list hash and that every v0 label appears.
  Not submitted; submission and stream choice wait for external review (D8).
  - [ ] Owner's steps (see notes) needs:decide who:curt
- [x] P12 business procedures (Phase 6) ^P12
  Static zero-script page `site/procedures/at-work.html`: call back on payment changes using details from before the request, dual approval on large transfers, no exceptions for senior staff, office printout.
  Mobile layout check passes.
  Office device, institution pairing and the offline meeting check are built (rows above); platform meeting plug-ins remain.

## Requests from other apps: Fragment Kit

Requested 2026-12-06; plan [`todo/fragment_kit_links.md`](todo/fragment_kit_links.md). FK1 and FK2 are built and deployed.

- [x] FK1 inbound `#/check` for a shared link's CID ^FK1
  Strict optional 256t CID, explicit saved-pair choice/start, and a separate document-answer screen.
  The full CID and fresh challenge are bound with domain-separated HMAC using existing direction keys (`spec/link-check-v1.md`); independent Python/WebCrypto vectors agree.
  No words on arrival, document fetch, opener reply or CID/word history.
  Explicit sent-document confirmation/decline, CID substitution, malformed links, offline exchange/reload, hiding/navigation, late crypto and office staff attribution covered.
  No new primitive/service.
  Real-device/usability acceptance remains.
- [x] FK2 signed links (`spec/link-v1.md`, `#/sign-link`, `#/verify-link`) ^FK2
  `P2PMFA-LINK1.` token (349 characters, same size for every document): presence-v1 signing keys and protection under label `p2pmfa-link-v1`, binding the full CID, issue time and expiry (default 30 days, at most 366) for one pair and direction.
  Independent Python/WebCrypto vectors (`spec/link-vectors.json`) agree.
  Strict routes; explicit pair choice and confirmation; the token is shown with Copy.
  Verify tries confirmed pairs, keeps nothing and writes no history; plain reasons for a different document, expired, not yet valid, made on this device, and could not verify.
  **No opener reply:** this app's `Cross-Origin-Opener-Policy: same-origin` severs the opener, so paste is the only return path (relaxing it is an owner decision).

## Open owner decisions

See master plan §12. Taken as proposed so far: D2 (MIT), D3 (free local core; metered
services at cost through users' accounts), D5 (no accounts in Phase 1), D6 (taken 2026-12-08: covert variant rejected, no-software duress phrase published, open-duress app code deferred),
and D9 (sibling enhancement plans added and pushed).
Delayed weakening accepted 2026-12-02: automatic after an announced 24-hour wait, without
old-circle approval; disclosure stops immediately. An authenticated DBA dashboard device may start
the full 24-hour exit without fresh sign-in (accepted 2026-12-02). Runtime implementation in sibling repos
is authorized; they are merged and deployed (checked 2026-12-15).
D4 confirmed 2026-12-02 (all three registered; split as §9). D7 taken as proposed 2026-12-03 (bring-your-own Twilio, US first, always announced; hosted only after legal review). D1 (Signet) taken as proposed 2026-12-15. Still open: D8 (external review of the spec, Phase 0).
Instructions for the owner-run device, usability, relay and external-review work:
[`docs/owner-checks.md`](docs/owner-checks.md). No live test or external review is claimed yet.

- [x] Signet ^D1 who:claude done:2026-12-15
  Master plan §12.
  Curt decided 2026-12-15: own spec and MIT code; ask about a compatible derivation. Draft in docs/signet-outreach.md, not sent.
- [ ] Send the Signet message, or drop it ^signet-send who:curt needs:ops
  Edit and post docs/signet-outreach.md as a GitHub issue. It is public.
  Owner 2026-12-16 (asked in session): send it, after the owner edits the draft

## Ecosystem principles

One task per declared deviation's plan (AGENTS.md, "Deviations"). When a task is done, remove
its deviation from AGENTS.md in the same commit.

- [x] Remove the SubEtha bearer-token path; reach services through the DBA frame ^frame-only-tokens who:claude done:2026-12-15
  §8.3.3, §10.5. Tokens are typed into the app origin today (docs/online-alert-setup.md, `app/js/screens/callback.js`); the frame is built (`app/js/providers/dba-frame.js`).
  The app has no token field and its CSP no longer allows subetha.us. Short pages reuse a saved DBA approval that covers the route (Curt, 2026-12-15). Unit, e2e and test:phase2:browser pass with real frame approvals.
- [x] Move service origins into one configuration module a fork can override ^service-origins who:claude done:2026-12-15
  §3.3.4, §3.2.1. Hard-coded in `app/js/providers/http.js`, `hashbin-operation.js`, `hashbin-practice.js`, `evidence-readback.js` and `dba-frame.js`.
  app/js/services.js; npm run services:write and check:services; docs/self-hosting.md. Also covers this copy's own addresses.
- [x] Vendor jsQR's LICENSE and record its hash ^jsqr-license who:claude done:2026-12-15
  §2.2. `app/vendor/jsQR.js`; `VENDOR.json` records only the license name.
  app/vendor/jsQR.LICENSE.txt, hash in VENDOR.json, checked by npm run check:vendor.
- [x] Show a visible "link not recognized" screen for unknown routes ^unknown-route who:claude done:2026-12-15
  §5.3. Unknown `#/…` routes fall through to the home screen (`app/js/app.js`).
  app/js/screens/not-found.js; unknown routes, sub-routes and missing pairs or sheets say so. tests/e2e/not-found.spec.js.
- [x] Adopt Fragment Kit, or keep this as a permanent deviation ^fragment-kit who:claude done:2026-12-15
  §12.1.1. The app has its own QR, 256t CID, fragment parsing and DBA-frame code.
  Curt decided 2026-12-15: adopt everything. Starts in the kit's repository with DBA frame 1.6 and this app's stricter checks.
  Kit v0.9.0 supplies QR, 256t addresses, the DBA frame client and the dialog; vendored copy checked by npm run check:vendor. Our strict #/ link routes stay here (the kit has no hash-route parser) but use its address check. Unit 252, Chromium 177 and test:phase2:browser pass.
- [x] Vendor qrcode-generator's MIT license text ^qrcode-license done:2026-12-15
  §2.2. The npm package ships no license file, so app/vendor/qrcode.LICENSE.txt comes from upstream at a pinned commit; hash in VENDOR.json.
- [x] Let a person reconnect after revoking this app's device in DBA ^dba-reconnect who:claude done:2026-12-15
  The frame keeps offering the revoked credential until it expires, so sign-in says "not confirmed". Its "forget" popup would fix that, but our Cross-Origin-Opener-Policy: same-origin cuts the popup off from the frame. Choose same-origin-allow-popups here, or have a DBA frame release drop a credential once it is refused as revoked.
  Curt decided 2026-12-15: fix it in DBA's frame. Handed to claude.
  DBA frame 1.6 (39a1d98, live) asks DBA before reusing a credential and drops a revoked one. The app pins 1.6 for both uses (was 1.2 and 1.3); test:phase2:browser revokes on the real dashboard, then reconnects with a new approval.
- [x] Ask for one DBA approval that covers all of a person's saved routes ^dba-one-approval who:claude done:2026-12-15
  DBA keeps one approval per app. Switching between a sending topic and a receiving topic replaces it, so the person approves and pays again each time. One approval for every saved route avoids that, at the cost of a wider grant.
  Curt decided 2026-12-15: yes, one approval covering all saved routes; say so before sign-in.
  app/js/alert-grants.js: every alert page asks for all verified routes on the account; pages refuse only an approval without their own route. test:phase2:browser: the setup approval serves both directions, and one new approval does again after a real revocation.
- [x] Finish the remaining ecosystem-principles audit (§3.3.3, §6.2, §7.1, §7.2, §8.3.2, §10.2) ^principles-audit who:claude done:2026-12-16
  Audited §3.3.3 (local mode in docs/self-hosting.md), §6.2 (CID verified on IndexedDB reads in practice-storage.js and evidence-publish-storage.js), §7.1 (docs/links.md), §7.2 (strict #/slow-down query validation), §8.3.2 (pins DBA frame v1.6 only) and §10.2 (immediate Stop all app sharing, DBA v1.6 revocation, push removal). Unit, lint, checks and 25 Chromium e2e tests pass.
- [x] Serve /.well-known/256t-app.json capability manifest (§7.9) ^app-manifest who:claude done:2026-12-16
  Serves app/.well-known/256t-app.json with CORS and cross-origin CORP headers in app/_headers, synced with app/js/services.js by scripts/build-services.mjs, verified by scripts/verify-production.mjs, cached by app/sw.js, and checked against fragment-kit's parseAppManifest in tests/unit/app-manifest.test.js.
- [x] Support #r1. return-URL callbacks on #/sign-link (§7.8) ^r1-sign-callback who:claude done:2026-12-16
  Vendored Fragment Kit core/callbacks.js and core/storage.js; #/sign-link captures and strips return/state/verb synchronously on startup (R1.3), shows exact return origin before explicit return or cancellation (R1.4/R1.5), returns #r1. payloads accepted by createCallbacks().accept, and declares verb sign in app/.well-known/256t-app.json. Unit (258) and Playwright signed-link/link-check/not-found (14) tests pass.

## Architecture: single sources and boundaries

From the 2026-12-20 review: knowledge stated once, in a table or generator, and module boundaries
a check enforces. Fixes first, then tools that would have flagged each problem.

- [ ] Name a pair's sending and receiving direction once, in core/protocol.js ^pair-direction
  pair.role === 'a' ? 'a2b' : 'b2a' (or the reverse) is inlined 18 times in 12 files, 5 of them screens; link-sign.js:11 and presence-state.js:3 each define their own helper. Add outgoing(pair)/incoming(pair), use them everywhere, and lint against the inline form.
- [ ] Make the route table the one source for routes, setup-free routes and the pair-id pattern ^route-table
  app.js:115 keeps a separate list of routes that work before setup; [0-9a-f]{32} is repeated 16 times; docs/links.md and disclosure panel.route values are not checked against app.js. Put public and id patterns in the table and check docs/links.md and panel routes against it.
- [ ] Declare online features in the disclosure statements, not in build-disclosures.mjs ^online-disclosure-field
  build-disclosures.mjs:11 hard-codes six feature names to decide which statements are online. Make it a field of the statement, and export feature IDs as constants instead of bare strings in sharing.mode('…') calls.
- [ ] Give IndexedDB one transaction helper and store-name constants in store.js ^storage-transactions
  Seven modules hand-roll db.transaction() with the same boilerplate and raw store names (alert-storage, reminder-storage, push-inbox, practice-storage, evidence-publish-storage, account-circle-storage, store). One storeTransaction(stores, work) in store.js; no other module calls db.transaction.
- [ ] Build the vectors and vectors:write commands from one list of references ^vectors-commands
  package.json vectors checks link_ref.py but vectors:write omits it: the two hand-kept lists have drifted. One script that loops over a single list of (reference, vectors file) pairs.
- [ ] Derive the service worker cache version from the cached files, or check it ^sw-version
  sw.js:6 VERSION ('…-80') is bumped by hand when any cached file changes, and nothing checks it. Compute it from a hash of FILES' contents with a --check in CI, so a stale cache cannot ship.
- [ ] Remove the stale API_ROUTES comment from check-file-sizes.mjs ^size-check-comment
  check-file-sizes.mjs:37 describes a docs:generate/API_ROUTES rule copied from another repository; it sits above the lockfile rule and is wrong here.
- [ ] Make Phase 2 test scripts use SERVICES and one request-forwarding helper ^test-origins
  scripts/phase2-*.mjs hard-code https://hashbin.org, subetha.us, 256t.us, devicebasedauth.org and app.p2pmfa.org; the X-P2PMFA-Browser-Origin forwarding block (maxRedirects 0, timeout 15000) is copied 5 times.
- [ ] Add a single-source rule to AGENTS.md ^single-source-rule
  New knowledge goes into the existing table, statement or generator, never a second copy or a special case in a validator; name the tables (services.js, disclosures/, route table, store.js, protocol.js).
- [ ] Identify tools that would have flagged each issue from the 2026-12-20 review ^arch-tools-survey
  For each task in this section, name a tool or custom check that would have caught it (e.g. copy detection such as jscpd, import rules via ESLint no-restricted-imports, dependency-cruiser or eslint-plugin-boundaries, duplicate-literal lint, generated-list drift checks) and say why it was or was not chosen. Write it up in docs/architecture-checks.md.
- [ ] Keep screens off store.js and providers/; move domain logic out of screens ^screen-boundaries after:storage-transactions,pair-direction
  31 of 37 screens import store.js or providers/ directly; checks.js holds key derivation and KIND_TEXT. Decide the layer screens go through, move the logic there, then enforce it with ^import-boundaries.
- [ ] Enforce module boundaries in lint ^import-boundaries after:arch-tools-survey
  Screens may not import store.js or providers/; only store.js calls db.transaction; only providers/ call fetch. Run under npm run lint; use a ratcheted baseline until ^screen-boundaries is done, as check:file-sizes does.
- [ ] Add copy-paste detection with a ratchet to CI ^duplication-check after:arch-tools-survey
  Covers app/, guarded-line/, scripts/ and tests/; excludes generated files and vendor/. Baseline today's duplicates so the count can only fall, like check:file-sizes.
- [ ] Check hand-kept lists against their source in CI ^drift-checks after:arch-tools-survey
  Paired package.json scripts, sw.js VERSION, docs/links.md against the route table, and generators or validators that name features or routes by hand. Each as an npm run check:* script.
- [ ] Run the new architecture checks in preflight and the release build, not only CI ^arch-checks-release after:import-boundaries,duplication-check,drift-checks
  Add them to scripts/preflight.mjs and to the checks before npm run deploy / release:build (docs/deploy.md), and list them in the AGENTS.md command table.
