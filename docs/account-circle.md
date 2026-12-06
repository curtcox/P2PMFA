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
bytes. This adapter check uses disposable scoped devices and an in-memory dispatch hook;
the visible screen's durable claims and stop cases are covered by browser fixtures. Joined
real-service screen/frame acceptance, production deployment and real-device checks remain.
