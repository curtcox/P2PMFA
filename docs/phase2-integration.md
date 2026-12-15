# Phase 2 service integration checks

`npm run test:phase2` starts real local DBA, HashBin, Cronly and SubEtha Workers. It uses
disposable prepaid test credit, actual authorization-code/PKCE account links, Durable Objects,
alarms and queues. It does not contact production services, send SMS, call anyone, or enable
network features in the identity app. No production account or provider key is required.

`npm run test:phase2:browser` adds two real Chromium app stores to the same checkpoint. It
uses visible offline pairing, signing-key comparison, separately consented DBA sign-in,
two-way practice verification and the short signed-check, callback, receiving and saved-inbox
pages. The accounts are linked to local DBA; browser requests use short-lived, topic-limited
devices approved through the actual pinned DBA frame and local approval page. No
production request, native notification, text or call is sent.

The browser variant also drives `#/account-circle` through actual immutable DBA frames 1.3
and 1.2, owner approval pages and HashBin, starting from the real setup-draft handoff page.
To run just that handoff and screen acceptance with the same
pins and isolated four-Worker stack, use `npm run test:account-circle:browser`. It shares the
same checkout environment variables and `-- --port-base N` option described below.

It then follows the response-note screen's real two-file export into encrypted publishing on
that bound account. Actual narrowed DBA approval, helper quorum and the server wait precede
one paid upload. Its success reply is deliberately lost; fresh read-only enrollment and
independent receipt/byte readback recover the original charge without another dispatch.
Key/plaintext exclusion, offline charge proof and offline opening are checked. To run only
the handoff, binding and encrypted-file screen sequence, use
`npm run test:evidence-publish:browser` with the same checkout variables and port option.
The app accepts a zero-height panel measurement while the real frame is hidden, then reveals
it at the minimum height; malformed or excessive measurements still disconnect.

## Reproduce

Use clean checkouts at the full commits in `scripts/phase2-revisions.json`. The runner checks
each HEAD and rejects tracked changes before starting. The DBA and Cronly features currently
live on `codex/p2pmfa-binding-review` (including circle/wait, frame policy reads, persistent service attachments and exact release timing) and
`codex/p2pmfa-one-shots`; HashBin uses `codex/p2pmfa-binding-setup`. They are not deployed.
Do not move your main checkouts just to run this test; separate worktrees are suitable.

Install dependencies in the siblings first:

- DBA, HashBin and Cronly: `npm ci` in each checkout.
- SubEtha: `pnpm install --frozen-lockfile` and `pnpm build` (pnpm 10.28.0).

By default the checkouts are siblings named `device-based-auth`, `hashbin.org`, `cronly` and
`subetha`. Select different paths with `DBA_DIR`, `HASHBIN_DIR`, `CRONLY_DIR` and `SUBETHA_DIR`:

```sh
DBA_DIR=/path/to/dba-worktree CRONLY_DIR=/path/to/cronly-worktree npm run test:phase2
```

Node 22.13+ and permission to listen on loopback ports are required. The default eight-port block
is 18870–18877; select another with `-- --port-base 19870`. An occupied port aborts startup and
leaves existing servers alone. Worker processes, registries and storage belong to this launch;
success, failure and handled interrupts terminate its process groups and remove its temporary
directory. The runner supplies explicit environment files and a minimal environment, preventing
the siblings' `.dev.vars`, `.env` and ambient production credentials from being loaded.
HashBin alone receives a newly created local DBA verifier key and disposable native-key/OAuth signing secrets through a generated mode-0600
environment file. It never enters process arguments, printed output or the repository. Every
other Worker receives an empty file. Denied online decisions spend only disposable operator
credit; the tests separately check that they do not charge the publishing account.

For the browser variant, also run `npm ci` in P2PMFA and `npx playwright install chromium`
(`--with-deps` on a Linux host that needs browser libraries). The app uses an additional
ephemeral loopback port, separate from normal development servers. The runner owns and closes
that server and Chromium on success, failure or handled interruption. Each browser has its
own IndexedDB and offline service-worker cache. Canonical SubEtha and HashBin requests are
routed only to their pinned local Workers: API response statuses, receipt bodies and ciphertext are
unchanged; URL routing and local-origin CORS headers are adapted by the test harness. Other
remote destinations are blocked. This does not test production DNS, TLS or browser CORS.

The browser launch also creates disposable DBA/SubEtha/HashBin ingress modules in its temporary
directory. They import and re-export the pinned Workers and change only the incoming origin
for requests tagged by the browser harness. Each accepts its one fixed canonical HTTPS origin
in local mode and removes the tag before the original Worker runs. This preserves the URL
signed by an unmodified DBA frame; credential and DPoP verification remain in the real Worker.
Untagged API and job requests keep their loopback URLs. No sibling checkout is edited.
The real frame and API response bodies are unchanged. The harness adds the exact local DBA
origin to the frame's connection policy so it can poll the local issuer's enrollment URL;
local-origin CORS headers are adapted as above. Browser runs disable SubEtha's status-list
cache for revocation checks. They do not measure production cache or webhook latency.

The separate `Phase 2 local integration` CI workflow installs those exact pinned revisions and
runs the browser variant. Updating a pin requires rerunning the scenario. The ordinary app tests
continue to run independently and need no sibling checkouts.

## What it verifies

1. The protected person and two other DBA accounts consent to target-bound invitations.
   An invitation cannot be accepted by the other helper; ordinary deletion cannot erase an
   active circle. Account links use actual OIDC/PKCE, not fictional joined summaries.
2. HashBin's actual upload endpoint asks its online DBA verifier for a circle-gated credential.
   An audience policy requires circle gates for `hashbin:content:write`. Credentials issued
   before that policy, with no gate or with an owner-only alternative, are refused. The owner
   cannot approve. With one approval, and with both approvals before the server deadline,
   upload history and the publishing balance stay unchanged. Only after the full quorum and
   wait does the endpoint publish one invented file, charge the returned price and serve its
   exact bytes. The completed approval cannot be reused to charge for a retention extension;
   the fresh request can be vetoed. This scenario runs before the first cached audience lookup.
3. A Cronly server job enrolls through DBA with a publish grant restricted to one SubEtha topic.
   Two fresh X25519 pairing roles independently derive their keys. Only a fixed-size encrypted
   practice alert is saved in the Cronly action and sent by a real one-shot alarm and queue.
   A separate, explicitly allowed SubEtha account reads exactly one message from the private
   topic, with byte-for-byte ciphertext preservation. Its paired key opens the alert; an
   unrelated pair key, reflected direction and repeated event are rejected. Scheduling retries
   reuse one identity; cancelling another reminder produces no second message or run.
4. The disabled app adapters run against these real Workers with invented local consent.
   SubEtha verifies private-topic policy with a limited sender credential and reads with a
   separate subscribe-only one, added by the harness where the frame would sign. It checks the app origin’s CORS preflight headers and
   recovers a lost publish reply by exact ciphertext readback and polls as a separate
   reader. Cronly recovers a lost schedule reply with a keyed dry run and independent GET,
   rejects changed input, leaves an unknown intent uncreated, preserves one identity on
   explicit replay, and confirms cancellation by readback. The Cronly adapter scenario runs
   before the reminder executes to respect the service's per-job one-minute cooldown.
   A separate dedicated app reminder job uses the exact setup template and scoped DBA
   account-summary/job/action read and job run permissions. Its independently computed
   definition fingerprint must match the service quote. Lost scheduling replies recover
   without another create; its real alarm/queue publishes the exact encrypted JSON input,
   and the separate paired reader authenticates the message. Another job is refused.
5. Actual scoped DBA devices read owned policy without admin, exchange an encrypted alert
   through a receiver-owned inbox, quote/register/reuse an owned Web Push endpoint, reject
   another device’s deletion, and confirm removal by readback. The endpoint is deleted before
   publishing, so the test never sends an external push. SubEtha is pinned to the read-only
   policy support on `codex/p2pmfa-device-topic-read` (`8e0a942`); production deployment remains.
6. Cancelling a reminder and successfully delivering another both leave the DBA action pending.
   Only the authoritative DBA decision becomes eligible at the stored server deadline. A fresh
   request can be vetoed; the earlier quorum and reminder cannot authorize it.
7. Removing a helper requires a durable announcement in both consenting accounts' DBA inboxes
   and a deadline at least 24 hours later. The old roster stays in force. Stopping disclosure
   is immediate without shortening that deadline or removing approval authority. Cancelling
   the weakening preserves the stronger policy.
   An actual DBA device with only `dba:circles:read` for this exact gate reads the aggregate
   server policy, quorum, wait, authority/disclosure counts and pending-change timing. The
   returned data contains no private roster or invitation material. Other-circle reads,
   dashboard/roster access, invitations, edits and credential listings are refused. Reads
   leave the protected action pending. Disclosure stop lowers receiving counts while keeping
   approval authority and the announced deadline; cancellation preserves the stronger quorum.
   The real app policy adapter refuses pending weakening and insufficient receiving approvers;
   restoring disclosure after cancellation restores a valid preflight. Both app practice uploads
   use a combined device grant and a fresh policy check immediately before dispatch.
8. The browser variant pairs two independent stores offline, compares signing words, and
   practices each direction through the real private topics. A signed question is explicitly
   sent, received and answered Yes; a later signed not-me correction warns both local ends.
   Exact service receipts remain separate from identity answers. Both browsers reload offline
   with the saved not-me warning and no provider request. Two practice publications, one
   question and two answers are the only sends before the callback check below. Both real
   answer success replies are deliberately lost: the uncertain Yes can still be corrected,
   and each exact answer receipt is recovered
   after reload without another POST. Recovering the older Yes does not undo not-me. Repeated
   real inbox reads create no duplicate saved alerts or change the negative result.
   At each signed transition a real pending DBA
   action still requires its circle approvals. No signed identity answer can approve it.
9. The short callback flow reuses the practised sending route with separate consent. Two
   connected tabs race one callback intent; exactly one real SubEtha publication succeeds,
   and its success reply is deliberately lost. Reloading both tabs preserves the uncertainty
   and prevents another send. A fresh connection recovers the exact original receipt through
   readback, without publishing again. The other paired store explicitly checks for new alerts
   and saves one unread callback. After an offline reload, opening authenticates it and marks
   it read locally; dismissal and another reload send nothing. A later real inbox read cannot
   restore the dismissed callback. The sender's original receipt opens offline, with no claim
   that the paired person saw it. These callback actions leave the DBA approval pending.
10. Two browsers connect through the actual immutable DBA frame 1.2 and its real approval
    page, using local account sign-in. The approval page shows the requesting app origin,
    price, exact topic and ten-cent monthly limit. The sender receives only publish/subscribe;
    the receiver receives subscribe only. Connecting does not publish or check the inbox.
    The frame holds the credential and signs canonical SubEtha requests, which the real
    Worker verifies. One encrypted callback is explicitly sent, saved unread by the paired
    browser and opened offline. The sender reconnects after reload using the saved DBA
    device without another approval. Its owner then revokes it through the real dashboard.
    After the issuer publishes its updated public status list, a fresh connection is refused
    specifically as revoked; no extra callback is published. The separate protected DBA
    action remains pending throughout. Cache/webhook latency in production is not measured.
11. The HashBin operation checkpoint also uses the encrypted response-note publishing
    adapter with an invented timeline and a fresh local opening key. Only the unchanged
    encrypted bundle reaches the real upload. Circle helpers see its exact operation resource;
    neither storage nor a publishing debit occurs before quorum and the server wait. The
    accepted reply is deliberately lost. Read-only recovery confirms the original operation
    and charge, then independently retrieves the exact ciphertext and opens it locally with
    the key. Repeated device/session POSTs cannot repeat a paid effect. A later public-download
    rate limit stays unconfirmed without buying more bandwidth or repeating the upload.
    Gate-pending polling follows the retry interval returned by DBA. This is adapter/service
    acceptance; the new screen's file, consent, concurrency and stop cases use simulated
    browser frame/provider traffic in the ordinary Chromium suite. See
    [encrypted-note publishing](evidence-publishing.md) for bounds and remaining acceptance.

The timed local inbox read is bounded at two minutes. This is automated API receipt evidence,
not proof that a person was reached or read an alert. The scenario does not wait a real day
for removal activation; DBA's own boundary/restart tests cover that transition.

## Still required before online protection

The app separately provides explicit own-account consent, tab-only SubEtha setup, DBA device
sign-in, verified subscription binding and optional browser background alerts. Its sharing
stop guard and [durable mailbox layer](alert-mailboxes.md) are joined to those app flows;
Chromium and unit tests cover their receipt recovery and stop races. Cronly practice reminders
now have their own consent, scoped DBA setup and durable intent ledger; see
[reminders](reminders.md). The default Node API checkpoint uses disposable consent and
in-memory replay claims. The browser variant adds actual app consent, authenticated durable
inbox/outbox state, actual local DBA frame/approval-page sign-in and offline reload through
two separate stores. It still does not replace real-device acceptance, production sign-in
or production contracts.

The reminder uses the draft per-pair S2 encrypted alert format in
[`spec/circle-alert-v1.md`](../spec/circle-alert-v1.md). Keys and plaintext remain in the test
process; Cronly and SubEtha see ciphertext plus account/topic/timing metadata. That envelope's
shared-key authentication is not a signature; the separate scoped-device scenario also checks
the independently signed A4 format. Human acknowledgement and production delivery remain.

The original upload checkpoint covers HashBin's scoped DBA credential path under an
operator-configured audience policy. A separate account-bound scenario now activates HashBin's
local-only persistent publishing/retention barrier and exercises alternate credentials against
it. The browser variant joins the setup/release-review screen to real services; production activation remains. The new
aggregate DBA policy endpoint provides a no-store, server-time snapshot. Action authorization
remains separate. DBA's boundary/restart tests prove its due-policy projection agrees
with authorization without committing policy, sign-in or request changes. The app now checks that aggregate policy at connection and immediately before a practice upload,
using the same combined DBA/HashBin device credential. The original DBA account and policy are pinned;
changed or pending policy and unavailable approvers stop publication. This check reads no private
roster. DBA now supplies the attachment prerequisite described below; HashBin adoption is covered separately for local-only publishing/retention below. The original credential-only scenario does not establish
account protection. The original legacy-upload scenario does not bind the body digest or reconcile a lost
successful upload reply. The separate app practice scenario below now uses a CID-bound
endpoint and exact operation write/read grants with read-only receipt recovery. The newer app flow also binds operation parameters and keeps a durable single-dispatch
claim plus authenticated original-charge receipt. A partial effect can stay unconfirmed; it is
not automatically retried. The account-bound checkpoint is separate; production protection remains.
The companion reminder scenario still queries DBA authorization directly.
Likewise, an inbox read is not an approval, a human acknowledgement,
push delivery, SMS delivery or the plan's staged-call exit test. Do not mark Phase 2 complete
from this checkpoint. Production service merges/deployments, production app acceptance and the
owner-run two-minute call exercise remain pending.


The joined app practice adapter now has a separate real-service checkpoint; see
[practice publishing](practice-publishing.md). It adds exact invented bytes, a one-use grant
with a per-grant minimum wait and a single exact operation resource, matching upload receipt, independent raw-byte verification,
a separate deliberately lost successful reply and read-only hash/byte recovery. A subsequent
download is rate limited and remains unconfirmed without a repeated upload or charge.
The HashBin pin includes its verifier compatibility branch and the new CID-bound raw-upload
endpoint. The app practice’s helper invitations must name its exact operation resource, including the CID and parameters. The same credential
is refused on another CID and on the legacy upload route before any publishing effect. The scoped DBA/SubEtha
check also transports and verifies the larger independently signed A4 envelope. Earlier
limits above still apply to the original reminder scenario and to production account protection.

The app practice now uses operation-bound write and read grants with original-account pinning.
Its real GET recovery confirms the exact saved publishing receipt and original charge, then
checks public bytes. A repeat POST as an ordinary account session returns 409 with no second
debit, upload or extension. Write-use exhaustion does not consume the separate read permission.
See [practice publishing](practice-publishing.md) for permanent claims, bounded capacity and
interrupted-dispatch limitations.

## DBA service attachment prerequisite

The pinned DBA checkpoint `ce3d7ec` adds persistent service-to-circle attachments. The local
runner exercises it through the actual JS verifier and Worker, with a separately consented
exact service-account management grant and a separately priced initial binding endpoint.
It checks original-account status, absence of private roster data, an unknown binding,
mandatory quorum and the full server wait even for an existing ungated delete grant, refusal
of owner approval, uncached one-use decisions, and exact-account release announcements.
A proposed release remains active for the full announced day; cancellation preserves it.
DBA unit tests cover the exact day boundary, restarts, late alarms, failed notices,
disclosure loss, replacement attempts and permanent-history limits. Its Chromium tests
cover the owner’s exact-account price review, the recipient’s notice and cancellation.

This DBA prerequisite uses a synthetic service account. The separate account-bound
checkpoint below activates a real HashBin account binding. Both services stay undeployed. The contract is in DBA’s
[service-circle specification](https://github.com/curtcox/device-based-auth/blob/ce3d7ec523c1c651fc92f53372adfb691cff5cda/spec/service-circles.md).


## HashBin account-bound publishing checkpoint

The pinned HashBin branch `codex/p2pmfa-binding-setup` (`d66e7a8`) retains the original
DBA issuer, account, circle and attachment on its own stable account. The runner prepares
older ungated writing and session credentials **before** the separate audience policy is
changed, along with real native API keys and a real PKCE OAuth grant. This setup publishes
nothing and does not warm HashBin's writing authorization catalog.

A separate exact-account management permission and explicit consent activate the local-only
barrier. An original-account status check independently recovers the saved attachment without
another binding or fee. Existing native keys, OAuth, the account's own session and DBA session
credentials then fail on legacy uploads, CID-only uploads, exact-operation uploads and the
publish dialog. They cannot extend retention or unlink the original DBA account. Balance,
upload history and absence of the invented file are checked before quorum and wait.

The older ungated exact-operation grant must now satisfy the saved circle. The owner cannot
answer. One helper is insufficient, two helpers cannot skip the server wait, and only the
final uncached decision permits a paid operation. Read-only receipt recovery preserves its
original charge. Another POST opens a fresh approval instead of reusing that quorum. An older exact retention
grant independently needs the circle quorum and wait before its extension can charge or
advance expiry.
Starting release announces this exact HashBin account to both helpers and keeps the barrier
for the full day; canceling preserves it. The scenario does not advance a real day: DBA's
boundary/restart tests and HashBin's authenticated released-status tests cover completion.

HashBin's unit tests include stale admissions, failed reservation writes, original
identity/time checks, cold state, lost activation replies, relinking and serialized
move/restore refusal. Its
[account-circle contract](https://github.com/curtcox/hashbin.org/blob/35db229853187e887ffc4ad35302dabf0ad06489/docs/account-circle-binding.md)
defines the protected publishing/retention scopes, admitted-operation boundary and recovery
limits. Other HashBin actions, other services and new accounts are outside this checkpoint.
Production activation is disabled. Local joined screen acceptance is built below;
production merge/deploy and real-device acceptance remain.

The current DBA pin `4d1bd6f` adds exact attachment release timing; HashBin `d66e7a8` adds the
own-account public draft handoff and narrow review/check routes. The account-bound scenario
now runs the app's account-circle adapter with its actual requested scopes: saved draft and
live policy reads, one deliberately lost successful activation, read-only original-account
recovery, announced full-day release timing and cancellation. The read-only device is refused
on activation and update endpoints. A separate exact-resource, one-use check updates HashBin
and is independently read back. These reads do not request or cancel release.

The browser variant now also drives the actual account-circle screen through real frames
and owner approvals. Import sends nothing. The owner sees the app origin, fee and exact
resource/action/use/spending limits. A second tab reuses the real saved device; both race
one activation. The successful service reply is deliberately lost, then durable uncertainty
survives reload and separate read-only approval recovers the original binding. Owner-started
release is reviewed with its exact full-day deadline without changing HashBin; cancellation
preserves the active barrier. A separately approved explicit status update also loses its
success and recovers read-only after reload without a second update. Stop leaves the real
barrier active, and proof opens offline with no service request or publishing charge.
Read allowances differ by flow (six setup, twenty review, two update reads) so the immutable
frame requests fresh exact approval instead of reusing a broader covering credential.
Canonical-host routing and frame CSP/CORS are adapted by the harness; service response
bodies and signed proofs remain unchanged.

The draft now comes from HashBin's actual `/circle.html` page after visible own-account local
sign-in. Preparing and re-preparing, reload recovery and the genuine JSON download preserve
the same public draft. Exact identifiers, fee and scopes match service storage. Clearing the
gate clears the preview. Preparation/download leave both account balances, uploads and circle
attachments unchanged. Paste and downloaded-file imports deduplicate into one unattempted
local app record, without provider requests. The handoff page restores the same draft after
the later real activation without another prepare. The same test continues through actual
frame approvals, activation and recovery described above.

The harness resolves only HashBin's static same-origin canonical redirects through loopback;
native browser redirect follow-ups can bypass route handlers. It checks the actual app link
destination and redirects only that entry navigation to this launch's loopback app, where
local-only issuers may be imported. No page body, setup byte or API reply is invented. Account,
link and circle prerequisites use real local APIs; production Clerk sign-in, a real full-day
wait and production/real-device acceptance remain outside this checkpoint.
