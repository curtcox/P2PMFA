# HashBin account-circle setup and review

`#/account-circle` is the app handoff for the local-only HashBin publishing and retention
barrier. It does not protect bank payments, other HashBin actions or other accounts.
Production activation is disabled in HashBin; no production protection is claimed.

## Set up

1. In HashBin's own signed-in `/circle.html` page, prepare or restore the public setup draft.
   It names the original HashBin account, DBA account and issuer, gate, binding, protected
   scopes and quoted initial fee. It contains no credential or private roster.
2. Import the file or paste the JSON in the app. Importing saves only public metadata locally,
   clears the input and makes no request. At most twenty records are retained.
3. Review the identifiers, fees and sharing statement, then consent and connect for setup.
   The app requests exact-resource read and one-use management permissions plus an exact-gate
   aggregate policy read. Each grant has a one-cent monthly cap. The original DBA account,
   active policy, receiving approvers and minimum wait must match.
4. Choose **Turn on this account circle**. The app rereads saved state and the pinned policy,
   durably claims this activation across tabs, then sends explicit consent and the quoted fee
   cap. It independently rereads the active receipt before showing success.

Connecting replaces this app origin's DBA grant and stops local background alerts. Reconnect
alert routes afterwards; delete old SubEtha endpoints to stop their rent.

The read grant allows six uses for setup, twenty for read-only review, or two when connecting
for a separate status update. Each management/update grant permits one use. Distinct read
allowances make the immutable frame request new exact approval when switching flows, rather
than returning a covering credential with extra audiences or write permissions. The app still
rejects a broader returned connection.

## Recover or review removal

An attempted activation is never sent again by this app, including after a lost reply, reload,
stop or failed terminal save. Connect for read-only recovery to inspect the exact original
binding. An unresolved pending binding stays protective at HashBin; keep its original record.

Read-only release review contacts the original DBA binding through HashBin. It saves the
announcement state, full-day deadline or confirmed release separately from HashBin's saved
enforcement state. Cancellation can restore the no-release-pending view. A missing or malformed
reply preserves previous proof. Passing local time never records a release.

Updating HashBin from original DBA status requires a separate connection and explicit action,
with a one-use `hashbin:circle:check` grant. A durable cross-tab claim prevents repeat dispatch
after uncertainty; a newer saved server check can recover it read-only. This app has no release
request, cancellation, approval, roster-edit or shortened-wait permission. Use the original
DBA dashboard for those owner actions. Stop sharing does not remove account protection.

## Local safety and verification

All online actions require separate consent. Stop, leaving, consent removal and hiding abort
the connection and fence local proof writes; the DBA approval step may remain open while
hidden. Saved snapshots remain viewable offline after stop. Requests pin the original account,
issuer, binding, gate, scopes and fee, reject broad grants and regressed receipts, and accept
only bounded, no-store JSON responses. No destination comes from imported metadata. Local
test issuers are accepted only on a loopback app origin.

`app/js/providers/account-circle.test.js` checks metadata, grants, receipts, full-day timing
and asynchronous request pinning. `tests/e2e/account-circle.spec.js` checks the visible flow,
offline proof, lost-success recovery, changed identities/policy, cross-tab claims, failed
durable writes and stop fencing with simulated frame/provider traffic.

The pinned four-Worker runner also exercises the app adapter against real HashBin and DBA:
exact setup/policy reads, one deliberately lost successful activation, narrow read-only
recovery, full-day release timing and cancellation, refused activation/update with read-only
permission, and a separately authorized one-use status update. Responses are the real service
bytes. This adapter check uses disposable scoped devices and an in-memory dispatch hook.

`npm run test:account-circle:browser` uses the same pinned local Workers and drives the actual
screen through immutable DBA frames 1.3 and 1.2 and their real owner approval page. It checks
the requesting app origin, fees and exact grants, then connects a second tab using the saved
device. The tabs race one real activation whose successful reply is deliberately lost.
Reloading preserves the durable attempt; separately approved read-only recovery confirms
the original binding without another activation.

The owner separately requests release at DBA. Screen review saves its exact announcement and
full-day deadline without changing HashBin. Owner cancellation preserves protection. A new
exact approval permits one explicit HashBin status update; losing that success also recovers
through read-only saved state after reload, without another POST. Stopping sharing leaves
the real account barrier active; saved proof reloads offline without DBA or HashBin requests.
The full `npm run test:phase2:browser` command includes this acceptance alongside the existing
SubEtha/signed-check/callback tests.

The scenario now starts from the app's real HashBin handoff link. A fresh browser signs in
visibly with HashBin's local account prompt, then prepares the draft on `/circle.html`.
The displayed identifiers and fee must match the real saved draft. Reloading and repeating
preparation retain its identity; changing the gate field clears the old preview. Actual
HashBin and DBA balances, upload count and circle attachments stay unchanged during these
handoff actions. App enrollment/approval fees remain separately displayed in DBA. The real JSON download matches the copyable draft, and both paste and file
imports produce one unattempted local record without service traffic. After actual activation,
the handoff page restores that original draft without preparing again.

Static HashBin canonical redirects are resolved through loopback inside the harness because
native redirect follow-ups can bypass browser routes. The handoff's fixed production app link
is checked, then only its entry navigation is redirected to the launch's local app origin;
local test issuers cannot be imported on a production origin. Page/script bodies, setup bytes
and API replies are unchanged. This checks local sign-in, not production Clerk sign-in, does
not wait a real day, and does not test real phones. Production deployment and real-device
checks remain.
