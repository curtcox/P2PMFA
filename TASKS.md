# P2PMFA: work

The work list for this repository, in [Tasklines](https://github.com/curtcox/todo/blob/82743030a7407ae35a89abcde853a261e8251a09134b2a2c74a07f55ff42eede/docs/formats/tasklines.md):
the only source of truth for project status. If another document disagrees with it, this file wins.
Agents: see "Work tracking" in [AGENTS.md](AGENTS.md). Finished tasks are in
[TASKS-done.md](TASKS-done.md).

- **Last updated:** 2026-12-24
- **Production update:** CI deployed all three P2PMFA Workers from `3b0895e9` on 2026-12-08.
  All 129 public app/site static files match the committed source byte-for-byte. Live headers,
  cached assets, procedure/print pages, test exclusions and redirects pass independent verification.
  This publishes the app/site code described here and in the archive, including earlier "not deployed" build
  checkpoints. Later pushes to `main` deploy after CI passes.
- **Sibling services:** on 2026-12-24 the commits in `scripts/phase2-revisions.json` were each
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

- [-] Spike: web key storage ^spike-web-key needs:ops who:curt #external
  `docs/spikes/web-key-storage.md`.
  Desktop engines done; iOS and Android devices pending.
  Owner 2026-12-31 (asked in session): shrink the phone checks to three sittings: device-based-auth with SubEtha, P2PMFA offline, P2PMFA online. Folded into ^exit-two-real. Desktop engines were done; no phone was tried.
- [ ] External review of the spec ^D8 needs:decide who:curt start:2027-03-27
  D8.
  Questions listed in spec §8.
  Owner 2026-12-16 (asked in session): outside security reviews are deferred; the app stays in beta and the Internet-Draft stays unsubmitted
  Put off by the owner, as noted above. No date was named, so this returns for a look on 2027-03-27
  Owner 2026-12-31 (asked in session): “Plan all three together with a shared reviewer shortlist and separate scopes. Bring me the plan before any outreach or spending.” Planning is tracked in ^review-planning.
  The plan to approve: docs/security/review-plan.md.
- [x] Prepare a coordinated plan for the three independent reviews ^review-planning who:claude needs:docs done:2026-12-31
  Prepare one reviewer shortlist and separate review scopes for P2PMFA (^D8), Device Based Auth (^L12), and notjustme (^PL5). Use each project's review materials and release gates. Bring the plan to Curt for approval before any outreach or spending.
  docs/security/review-plan.md: order, three scopes, six reviewers from their own sites, NLnet as a way to pay. Nobody contacted, nothing spent. Waits for the owner: the order, whom to ask for quotes, NLnet, and a spending limit.

## Phase 1: ID app (`app/`)

- [/] Device unlock before showing codes (A8, stolen phone) ^device-unlock-before
  Optional WebAuthn platform gate with required user verification; offline Chromium virtual-authenticator test passes.
  Real-phone checks in `docs/owner-checks.md` pending.
  UI lock, not encryption of stored keys.
  - [-] Check on real phones that codes stay hidden until the device unlocks (docs/owner-checks.md, step 8) ^device-unlock-phones needs:ops who:curt #external
    Owner 2026-12-31 (asked in session): merge the overlapping phone checks. This is step 8 of ^exit-two-real; the feature need not wait for it.
- [ ] Exit: two real phones in airplane mode pair and verify both ways ^exit-two-real needs:ops who:curt #external
  Needs a deployed HTTPS origin and two phones.
  Owner 2026-12-31 (asked in session): merge the overlapping phone checks. Step 8 (device unlock) covers ^device-unlock-phones.
  Owner 2026-12-31 (asked in session): shrink the phone checks to three sittings: device-based-auth with SubEtha, P2PMFA offline, P2PMFA online. Now also covers the phone questions in docs/spikes/web-key-storage.md (from ^spike-web-key); for eviction, leave one paired phone unused for 8 weeks and look again.
- [ ] Exit: five people over 65 complete a check in < 30 s ^exit-five-people needs:ops who:curt start:2027-04-01 after:exit-two-real,online-production
  Usability session.
  Curt chose “Keep the five-person usability test as a Phase 1 exit requirement.” Run the documented session in docs/owner-checks.md and record the results.
  Owner 2026-12-31 (asked in session): still required, but after 2027-04-01 and once ^exit-two-real and ^online-production pass, so that nobody is brought in to test something broken.
- [/] Publish builds by hash on hashbin (§8) ^publish-builds-hash
  Deterministic committed-source archive, per-file SHA-256 manifest and independent byte-for-byte rebuild check built.
  CI saves verified artifacts; optional pinned DBA Actions publish with signed workload provenance (`docs/releases.md`).
  Owner must configure a linked-account trust policy via `P2PMFA_HASHBIN_POLICY`; no HashBin build published yet.
  - [ ] Set the linked-account trust policy (`P2PMFA_HASHBIN_POLICY`) so builds can be published on HashBin ^hashbin-build-policy who:claude
    Owner 2026-12-31 (asked in session): agents may run this as a guided session with the owner present, using the owner's signed-in Chrome. Limits: the owner starts the session, signs in and approves; agents never type passwords or add money; it shares the $25 total agreed for live checks. Prepare everything first.

## Phase 2: slow down, circle, limits

- [/] S4 HashBin account-circle app setup and release review ^s4-hashbin-account
  Full row: [todo/status_notes.md](todo/status_notes.md).
  - [-] Try the account circle on production with real devices ^account-circle-live needs:ops who:curt #external
    Owner 2026-12-31 (asked in session): merge the overlapping phone checks. Now part of ^online-production; the feature need not wait for it.
- [/] S5/P6 golden-hour runbook ^s5-p6-golden
  Offline steps, payment-method guidance, private timeline and explicit unencrypted file/print export built.
  Official US guidance linked.
  Encrypted HashBin publishing is built separately below; production remains.
  - [-] Check the golden-hour runbook on production ^golden-hour-live needs:ops who:curt #external
    Owner 2026-12-31 (asked in session): merge the overlapping phone checks. Now part of ^online-production; the feature need not wait for it.
- [/] S5 encrypted HashBin publishing ^s5-encrypted-hashbin
  Full row: [todo/status_notes.md](todo/status_notes.md).
  - [-] Publish encrypted notes on production from real devices ^encrypted-notes-live needs:ops who:curt #external
    Owner 2026-12-31 (asked in session): merge the overlapping phone checks. Now part of ^online-production; the feature need not wait for it.
- [/] S4 HashBin practice publishing ^s4-hashbin-practice
  Full row: [todo/status_notes.md](todo/status_notes.md).
  - [-] Publish the practice file on production with a real account (docs/owner-checks.md) ^practice-publish-live needs:ops who:curt #external
    Owner 2026-12-31 (asked in session): merge the overlapping phone checks. Now part of ^online-production; the feature need not wait for it.
- [/] S2 background browser alerts ^s2-background-browser
  Separate permission/price review, device-owned endpoint registration plus readback, IDB v4 worker binding, authenticated encrypted inbox/replay commit, generic notifications, local stop/unsubscribe and readback-confirmed provider removal built (`docs/background-alerts.md`).
  Actual worker push events are tested; native OS notification API is stubbed in this headless runtime.
  Push-vendor/phone delivery and staged reach remain.
  - [-] Check background alerts on real phones (docs/owner-checks.md) ^background-alerts-phones needs:ops who:curt #external
    Owner 2026-12-31 (asked in session): merge the overlapping phone checks. Now part of ^online-production; the feature need not wait for it.
- [ ] Exit: circle reached within two minutes; waits and approver removal enforced ^exit-circle-reached after:online-production
  Staged acceptance after real integration; D3, D5 and D9 accepted.
  - [-] Time a real circle: reached within two minutes, waits and approver removal enforced ^circle-timed-live needs:ops who:curt #external
    Owner 2026-12-31 (asked in session): merge the overlapping phone checks. Now part of ^online-production; the feature need not wait for it.
  Its timing is measured in ^online-production.
- [ ] Try the online features on production with real accounts and phones ^online-production needs:ops who:curt #external
  Steps: docs/owner-checks.md, "Online features on production". Covers DBA sign-in, alert routes, callback, inbox, incoming and signed checks, reminders, their storage checks and circle policy. Automated checks use local Workers at the deployed versions; no signed-in production request has been made.
  HashBin keeps account-circle setup off in production until its CIRCLE_ACTIVATION variable and DBA_API_KEY secret are set (its TASKS.md lists this).
  Owner 2026-12-31 (asked in session): merge the overlapping phone checks. One session now also covers: account circle (step 5), golden-hour runbook, encrypted notes, practice file (step 5), background alerts, and timing a circle (reached within two minutes, waits and approver removal enforced). Scripts: docs/owner-checks.md.
  Owner 2026-12-31 (asked in session): shrink the phone checks to three sittings: device-based-auth with SubEtha, P2PMFA offline, P2PMFA online. This is the third.

## Later phases

Phases 3–6 remain in master plan §10. Phase 2 online enforcement must be built and tested
before dependent protection is claimed.

- [/] S8 guarded line on your own Twilio account (Phase 4) ^S8
  Twilio Functions + Sync in `guarded-line/`, no P2PMFA server.
  Announcement on every call, spoken screening (optional `ASK_FOR_WORDS` challenges callers including saved numbers before ringing, no secrets on Twilio), owner whisper, live two-sided transcription with bundled app rules, caller hold with private warning, one-time circle calls, optional fixed-prompt ElevenLabs screener voice (`/speak`, no caller speech sent), token-protected `/transcript-export` and JSON `/transcript-review` (titles/counts only), and optional H6 `/slowdown-webhook` (10-minute Sync cooldown for PebbleWatchButton/smartwatches).
  Offline `#/guarded-line` builds `.env`. 18 stand-in tests pass; real-call exit is an owner check (`docs/guarded-line.md`).
  Hosted version waits for legal review.
  - [ ] Make real calls through the guarded line on your own Twilio account (docs/guarded-line.md) ^guarded-line-calls needs:ops who:curt #external start:2027-07-01
    Owner 2026-12-31 (asked in session): phone calls, text messages, radio gateways and meeting plug-ins wait until 2027-07-01. They stay built and switched off.
- [/] S9 call-log monitor (Phase 4) ^S9
  Offline `#/call-log` (`app/js/call-log-monitor.js`, `docs/call-log-monitor.md`) scans up to 10 transcripts/voicemails/chats in memory, explicitly seeds S5 response notes with file names and warning titles only (never raw quotes), generates offline Cronly review (`/transcript-review`) and P7 check-in templates, and clears on leave.
  Disclosure `disclosures/call-log.json`; unit and offline Chromium tests pass.
  Live Twilio/Cronly run remains an owner check.
  - [ ] Run the call-log monitor against live Twilio and Cronly ^call-log-live needs:ops who:curt #external start:2027-07-01
    Owner 2026-12-31 (asked in session): phone calls, text messages, radio gateways and meeting plug-ins wait until 2027-07-01. They stay built and switched off.
- [/] S10 speakerphone listener with H7 (Phase 4) ^S10
  `#/listen` announces itself before starting, runs speech recognition only with the browser's on-device setting (fails closed otherwise, with typed-line fallback), and checks each line with the S7/S9 rules in memory, cleared on leave (`docs/listener.md`).
  Disclosure check now flags any speech recognition use.
  Unit and stand-in-recognizer browser tests pass; real speakerphone checks remain (`docs/owner-checks.md`).
  - [-] Try the listener on a real speakerphone call (docs/owner-checks.md) ^listener-phones needs:ops who:curt #external
    Owner 2026-12-31 (asked in session): close the small device checks and say in the docs what has not been tried on real hardware. A bug report reopens it.
- [/] S12 meeting check (Phase 6) ^s12-meeting-check
  Offline `#/meeting` (`app/js/meeting.js`): pick the paired people in a work meeting who are asking for something (work relations listed first, at most 12), choose money, code or other, then each gets their own special question to send privately, never aloud in the meeting.
  Each answer is recorded in that pair's history (with the staff name on an office device).
  Any failed or missing answer says to act on nothing and call back on a known number; never a verdict.
  Unit and three-browser offline Chromium tests.
  A plug-in inside meeting platforms (Zoom, Teams, Meet) needs their app registration and review: ops.
  - [ ] Register an app with Zoom, Teams or Meet, for a plug-in inside meetings ^meeting-app-registration needs:ops who:curt #external start:2027-07-01
    Owner 2026-12-31 (asked in session): phone calls, text messages, radio gateways and meeting plug-ins wait until 2027-07-01. They stay built and switched off.
- [/] Protocol Internet-Draft (Phase 6) ^standards-track-protocol
  `spec/draft-p2pmfa-word-checks-00.md`: kramdown-rfc Internet-Draft restating protocol v0 (pairing, codes, challenges, ratchet, paper grid) with BCP 14 requirements, UI requirements, security and privacy considerations and an Appendix A vector excerpt.
  `tests/unit/draft-vectors.test.js` checks every quoted vector, the word-list hash and that every v0 label appears.
  The checked-in draft declares Informational status and the Independent Submission stream. Posting the draft and requesting consideration wait for the independent review (D8).
  - [ ] Post the reviewed Informational Internet-Draft and request Independent Submission consideration ^submit-draft needs:ops who:curt after:D8 start:2027-07-01 #external
    Owner 2026-12-31 (asked in session): put off to 2027-07-01, since it waits on other work or a public launch. Agents may do the work it waits for before then.
    Owner 2026-12-31 (asked in session): “Aim for an Informational RFC through the Independent Submission stream after the independent review.”

## Requests from other apps: Fragment Kit

Requested 2026-12-06; plan [`todo/fragment_kit_links.md`](todo/fragment_kit_links.md). FK1 and FK2 are built and deployed.

## Confirming someone's identity to a service

Owner request 2026-12-23. A service should be able to ask a person who knows you, "Is this really them?",
and get a signed answer it can check. Today's signed checks stay between the two people, and
`spec/presence-v1.md` says a yes is not a DBA gate answer. That stays true: this is a separate format
with its own question.

- [x] Abuse analysis of confirming someone to a service ^identity-abuse needs:docs who:claude done:2027-01-01
  docs/abuse-analysis-identity.md, before any code. A controlling relative who refuses to confirm, or is told what the person does; a scammer who talks the confirmer through it; asking so often that people stop looking. Proposed rules: the person chooses and removes their confirmers; a confirmer sees the service and the kind of request, nothing more; no one is ever the only way to get in.
  docs/abuse-analysis-identity.md: nine harms, eleven proposed rules, four decisions for ^identity-decide, and what the tests must show. Two gaps are in DBA: its question tells a confirmer the exact action and device (filed there as ^private-identity-question), and the owner hears of a refusal but not of a yes (^identity-yes-notice). The receipt should be the format DBA already defines, not a second one.
- [ ] Decide the rules for confirming someone to a service ^identity-decide needs:decide who:curt after:identity-abuse start:2027-07-01
  The first version uses the three answers in ^identity-screen. Decide who may confirm, what information they receive, and what fallback the person has after ^identity-abuse.
  Owner 2026-12-31 (asked in session): put off to 2027-07-01, since it waits on other work or a public launch. Agents may do the work it waits for before then.
  Owner 2026-12-31 (asked in session): “Use the three planned answers for the first version, with the abuse review before implementation.”
- [ ] A signed receipt: I checked, it is them ^identity-receipt needs:js,python,docs,tests after:identity-decide
  spec/identity-v1.md, Python reference and vectors in one commit. Says who confirmed whom, how (in person, or a call back with request-bound words), when, the trust level of the pair, and the digest of the one request. Valid for minutes. Only an in-person or vouched pair may issue one. The service checks it without learning the pair secret; it needs a signing key it can recognize, bound to the confirmer's DBA account.
  docs/abuse-analysis-identity.md §4: use DBA spec/identity-checks.md as the receipt (it refuses extra fields, so the trust level stays a rule on the device).
- [ ] The screen that walks the confirmer through the check ^identity-screen needs:js,css,docs,tests after:identity-receipt
  Opens from an alert or a link. Says who asks and for what kind of thing, then guides the check: be together, or call back on a known number and compare words. Answers: "I checked, it is them", "It is not them", "I could not check". Never one bare Approve button, and no yes until the check is done. Disclosure file included.
- [ ] More than one confirmer for one request ^identity-several needs:js,docs,tests after:identity-receipt
  Two people check separately, and neither sees the other's answer first. One "not them" stops it. A service can ask for a number of confirmers, checked by DBA (`^mp-identity-gate` there).
- [ ] Practice confirmations ^identity-practice needs:js,docs,tests after:identity-screen
  As with today's drills: marked as practice and never accepted by a service. Someone asked once a year in a real emergency needs to have done it before.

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

- [x] Send the Signet message, or drop it ^signet-send who:curt needs:ops done:2026-12-31
  Edit and post docs/signet-outreach.md as a GitHub issue. It is public.
  Owner 2026-12-16 (asked in session): send it, after the owner edits the draft
  Owner 2026-12-31 (asked in session): post it as written, from the owner's GitHub account. Posted: https://github.com/digital-grease/signet/issues/66.
- [ ] Read Signet's answer and say what it means for a shared profile ^signet-reply who:claude needs:docs start:2027-01-15
  https://github.com/digital-grease/signet/issues/66. Replies in public are the owner's to approve. Any shared profile waits for the external review (^D8).

## Ecosystem principles

One task per declared deviation's plan (AGENTS.md, "Deviations"). When a task is done, remove
its deviation from AGENTS.md in the same commit.

## Architecture: single sources and boundaries

From the 2026-12-20 review: knowledge stated once, in a table or generator, and module boundaries
a check enforces. Fixes first, then tools that would have flagged each problem.

- [x] Name a pair's sending and receiving direction once, in core/protocol.js ^pair-direction who:claude done:2026-12-21
  pair.role === 'a' ? 'a2b' : 'b2a' (or the reverse) is inlined 18 times in 12 files, 5 of them screens; link-sign.js:11 and presence-state.js:3 each define their own helper. Add outgoing(pair)/incoming(pair), use them everywhere, and lint against the inline form.
  outgoing(pair), incoming(pair) and opposite(direction) in core/protocol.js replace every inline copy; ESLint no-restricted-syntax rejects new ones. Unit, vectors and e2e passed.
- [x] Make the route table the one source for routes, setup-free routes and the pair-id pattern ^route-table who:claude done:2026-12-21
  app.js:115 keeps a separate list of routes that work before setup; [0-9a-f]{32} is repeated 16 times; docs/links.md and disclosure panel.route values are not checked against app.js. Put public and id patterns in the table and check docs/links.md and panel routes against it.
  app/js/routes.js holds every pattern and whether it works before setup; isPairId and PAIR_ID_PATTERN are in core/protocol.js, enforced by lint; routes.test.js checks docs/links.md and panel routes.
- [x] Declare online features in the disclosure statements, not in build-disclosures.mjs ^online-disclosure-field who:claude done:2026-12-21
  build-disclosures.mjs:11 hard-codes six feature names to decide which statements are online. Make it a field of the statement, and export feature IDs as constants instead of bare strings in sharing.mode('…') calls.
  Statements say "online": true and the generator checks it against their mode, modes and network; FEATURES constants are generated into disclosures.js and lint rejects bare IDs.
- [x] Give IndexedDB one transaction helper and store-name constants in store.js ^storage-transactions who:claude done:2026-12-21
  Seven modules hand-roll db.transaction() with the same boilerplate and raw store names (alert-storage, reminder-storage, push-inbox, practice-storage, evidence-publish-storage, account-circle-storage, store). One storeTransaction(stores, work) in store.js; no other module calls db.transaction.
  store.js has STORES, storeTransaction, tableTransaction and ledgerTransaction; no other app module opens a transaction, enforced by lint. Failure tests in tests/e2e/store-transaction.spec.js; full e2e passed.
- [x] Build the vectors and vectors:write commands from one list of references ^vectors-commands who:claude done:2026-12-21
  package.json vectors checks link_ref.py but vectors:write omits it: the two hand-kept lists have drifted. One script that loops over a single list of (reference, vectors file) pairs.
  scripts/vectors.mjs runs one list in parallel for --check and --write; a unit test fails if a reference or vectors file is missing from it.
- [x] Derive the service worker cache version from the cached files, or check it ^sw-version who:claude done:2026-12-21
  sw.js:6 VERSION ('…-80') is bumped by hand when any cached file changes, and nothing checks it. Compute it from a hash of FILES' contents with a --check in CI, so a stale cache cannot ship.
  scripts/build-sw-version.mjs sets VERSION from a hash of the cached files (npm run sw:write); npm run check:sw fails in CI and preflight when it is stale.
- [x] Remove the stale API_ROUTES comment from check-file-sizes.mjs ^size-check-comment who:claude done:2026-12-21
  check-file-sizes.mjs:37 describes a docs:generate/API_ROUTES rule copied from another repository; it sits above the lockfile rule and is wrong here.
  Comment removed.
- [x] Make Phase 2 test scripts use SERVICES and one request-forwarding helper ^test-origins who:claude done:2026-12-21
  scripts/phase2-*.mjs hard-code https://hashbin.org, subetha.us, 256t.us, devicebasedauth.org and app.p2pmfa.org; the X-P2PMFA-Browser-Origin forwarding block (maxRedirects 0, timeout 15000) is copied 5 times.
  scripts/phase2-forward.mjs is the one forwarder; Phase 2 scripts take origins and audiences from services.js, checked by build-services.test.js. Browser acceptance runs in CI (phase2.yml).
- [x] Add a single-source rule to AGENTS.md ^single-source-rule who:claude done:2026-12-21
  New knowledge goes into the existing table, statement or generator, never a second copy or a special case in a validator; name the tables (services.js, disclosures/, route table, store.js, protocol.js).
  Added to AGENTS.md Rules, naming each table.
- [x] Identify tools that would have flagged each issue from the 2026-12-20 review ^arch-tools-survey who:claude done:2026-12-21
  For each task in this section, name a tool or custom check that would have caught it (e.g. copy detection such as jscpd, import rules via ESLint no-restricted-imports, dependency-cruiser or eslint-plugin-boundaries, duplicate-literal lint, generated-list drift checks) and say why it was or was not chosen. Write it up in docs/architecture-checks.md.
  docs/architecture-checks.md: ESLint core rules for boundaries, jscpd at 50 tokens with a per-file-pair ratchet for copies, our own --check generators for drift.
- [x] Keep screens off store.js and providers/; move domain logic out of screens ^screen-boundaries after:storage-transactions,pair-direction who:claude done:2026-12-21
  31 of 37 screens import store.js or providers/ directly; checks.js holds key derivation and KIND_TEXT. Decide the layer screens go through, move the logic there, then enforce it with ^import-boundaries.
  No screen imports store.js or providers/, or reads a pair's secret; lint enforces it with no baseline. Logic is in checks, pairing, pairs, link-proofs, paper-sheets, private-questions, response-notes and hashbin-session. Unit, vectors and e2e passed.
- [x] Enforce module boundaries in lint ^import-boundaries after:arch-tools-survey who:claude done:2026-12-21
  Screens may not import store.js or providers/; only store.js calls db.transaction; only providers/ call fetch. Run under npm run lint; use a ratcheted baseline until ^screen-boundaries is done, as check:file-sizes does.
  Screens may not import store.js or providers/ except what scripts/import-boundaries-baseline.json names exactly; fetch only in providers/; transactions only in store.js. All in npm run lint.
- [x] Add copy-paste detection with a ratchet to CI ^duplication-check after:arch-tools-survey who:claude done:2026-12-21
  Covers app/, guarded-line/, scripts/ and tests/; excludes generated files and vendor/. Baseline today's duplicates so the count can only fall, like check:file-sizes.
  npm run check:duplication (jscpd, 50 tokens) with a per-file-pair baseline of 128 copies that only goes down.
- [x] Check hand-kept lists against their source in CI ^drift-checks after:arch-tools-survey who:claude done:2026-12-21
  Paired package.json scripts, sw.js VERSION, docs/links.md against the route table, and generators or validators that name features or routes by hand. Each as an npm run check:* script.
  npm run check:drift covers paired scripts, CI/preflight/AGENTS.md lists and names in generators; check:sw and routes.test.js cover the rest.
- [x] Run the new architecture checks in preflight and the release build, not only CI ^arch-checks-release after:import-boundaries,duplication-check,drift-checks who:claude done:2026-12-21
  Add them to scripts/preflight.mjs and to the checks before npm run deploy / release:build (docs/deploy.md), and list them in the AGENTS.md command table.
  check:duplication and check:drift run in scripts/preflight.mjs (before release:build) and in CI verify, which deploy needs; lint carries the boundaries. check:drift fails if a check is missing from either. Preflight passed.
- [x] Share the code copied between screens ^screen-copies who:claude done:2026-12-21
  The callback, receive and signed-check screens repeat one connection flow; account-circle and evidence-publish repeat another; the two link screens repeat their clearing view. Lower scripts/duplication-baseline.json by all 16 screen copies.
  All 16 copies between or within screens removed; the duplication baseline went from 128 to 112 and names no screen. Shared parts: route-connection, page-session, private-view and sharing-parts in app/js/screens/. 285 unit tests, 180 Chromium browser tests, lint, static checks and vectors passed.

## Diagnostics

- [x] SubEtha releases its diagnostics client (its ^diag-client) ^diag-ready who:subetha #external done:2026-12-27
  SubEtha's client is on its main and live, 2026-12-23 (https://subetha.us/sdk/v0.1.0/reports.js).
  Finished in subetha as ^diag-client on 2026-12-23 (tasklines audit --fix)
- [x] "Report a problem": send a diagnostic log through SubEtha ^diagnostics needs:tests who:claude after:diag-ready done:2026-12-23
  Owner decisions 2026-12-22. An app sends a log only when the person agrees: they press "Report a problem", or accept the offer made after an error. They see exactly what will be sent first. Tokens, keys and message contents are always removed. Reports are encrypted on the sender's device; only the topic's owner, and agents the owner gives a read-only key, can read them. Everyone can report, signed in or not. An unpaid user can send 5 reports an hour and 20 a day from one device; a report sent in parts counts once.
  Use SubEtha's diagnostics client, with this app's topic in its configuration (none in a fork until its owner sets one), and record this app's own steps and errors. Leave out keys, names, circles and who verified whom. Reporting must not break use offline: keep the report until the person is online and agrees again. Test that reporting works signed out, that planted secrets are removed, and that nothing is sent without agreement. Disclose it where the app says what it sends.
  Claimed with --force: ^diag-ready is #external and only SubEtha may tick it, but its client is already on its main and live.
  "Report a problem" is on every screen and in About once an owner sets a topic; error messages are never recorded, and a report made offline waits for a second agreement. Off here: the owner still has to run 'subetha reports init @you/p2pmfa-reports' and set app/js/reports-config.js (docs/problem-reports.md). Evidence: 7 e2e tests open the sealed report as its owner would (tests/e2e/problem-reports.spec.js), unit tests in app/js/problem-reports.test.js, full Chromium e2e passed.
- [x] Say in the docs what has not been tried on real hardware: the speakerphone listener on a real call ^untested-hardware who:claude needs:docs done:2026-12-31
  Owner 2026-12-31 (asked in session): close the small device checks and say in the docs what has not been tried on real hardware. A bug report reopens it.
  Done 2026-12-31: README.md, "Not tried on real hardware".
