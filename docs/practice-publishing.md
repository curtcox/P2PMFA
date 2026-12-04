# HashBin practice approvals and waits

Open **PRACTICE: approvals and waits** from the home screen (`#/practice-publish`). The app
prepares invented public text: a PRACTICE heading, fixed explanation and random ID. There is
no free-text or response-note upload. Review the exact bytes before sending.

## Prepare and connect

Link your own DBA account in HashBin and fund both services as needed. In DBA, create an
active circle with at least two other consenting approvers and a minimum fifteen-second wait.
The app cannot read its private roster through the frame; check it in DBA and copy its gate ID.

Preparing is local. The app shows narrowed grants to copy into DBA's **Edit the grants** field.
Frame v1.2 cannot add `require` itself, so the person adds the gate constraints at DBA. The
returned permission must contain exactly two grants, both for one exact operation resource:

- `hashbin:content:write`: one total use, at most $0.01 monthly spend, exactly the chosen gate,
  at least fifteen seconds of minimum wait, no owner alternative or reused approval, and deny
  on timeout.
- `hashbin:uploads:read`: read only this operation, with at most the same monthly spending cap.
  It grants no write, account summary, upload list or other operation access.

The resource binds the CID, random operation ID, one-month retention, one-cent price cap and
text/plain media type. Broad, missing or substituted resources, extra actions and wider budgets
are refused. New bytes require reconnecting for their new operation.

After separate consent and explicit sign-in, an authenticated GET identifies the original
HashBin account without creating an operation. The app saves that account durably before
allowing publication. A failed save disconnects the frame and permits no POST. The account is
pinned for both publishing and later receipt reads. Connecting publishes nothing.

As before, switching DBA audiences can replace the app origin's earlier device permission.
Local background alerts turn off before sign-in. Reconnect alert routes afterwards and remove
old SubEtha endpoints to stop their rent. DBA enrollment and authorization fees are separate
from the one-cent HashBin publishing cap and are reviewed on DBA's approval page.

## Publish once

The local ledger commits uncertainty before dispatch. New records carry operation version 1.
Concurrent tabs cannot claim a local intent twice. The signed POST goes to
`/api/content/:cid/operations/:id`, with the three bound query parameters and an original-account
check. HashBin carries the canonical operation resource into DBA's scope and gate evaluation.
Helpers answer in their DBA dashboard; identity replies never answer that approval or skip a wait.
Only documented `gate_pending` replies are retried by the frame, within a bounded five minutes.

HashBin validates raw bytes, CID, media type and price cap, then durably reserves the sole
operation dispatch before any publishing mutation. Repeated or concurrent POSTs for the same
account/operation cannot store, charge or extend again, including session replays and restarts.
Different semantics under the same ID conflict. New operations do not run automatic model
publishing steps. Ordinary upload routes keep their existing behavior.

The service records at most one hundred permanent operation claims/receipts per account.
At capacity it refuses a new claim; it never evicts replay protection. This is at-most-once
dispatch, not guaranteed completion. A crash, partial effect or failed final receipt commit
can leave a permanently unconfirmed operation. Its claim is not reset or retried automatically.
An authorization use may already be consumed before a later refusal. Investigate uncertainty
rather than making another POST.

## Recover and read offline

The service receipt names the original account, operation, CID, retention, cap, type, size,
actual original charge and expiry. The app compares POST with an independent authenticated
GET, then independently checks public metadata and raw bytes from `256t.us`. Fixed destinations,
size/time bounds, redirect rejection and stop guards apply. No provider-supplied URL is followed.
A saved service receipt is API evidence, not an independently signed payment statement.

A lost successful reply remains unconfirmed locally. Choose **Connect to check this saved
practice**, agree and reconnect the original account, then separately choose **Check these saved
bytes without publishing again**. Those checks use GET only. A matching durable service receipt
and exact bytes can confirm the original charge without repeating publishing or extending rent.
Unknown and claimed-without-receipt operations stay unconfirmed. Another account, substituted
parameters or receipts are refused. A changed sharing revision or failed account write cannot
silently relabel the saved account.

Confirmed original charge proof is saved for offline viewing. Local records without an operation
version keep the earlier anonymous CID/byte readback: that cannot confirm the original charge.
A 404, empty result, rate limit or missing receipt never proves the upload failed. HashBin's
public allowance can permit only one download; a later rate limit stays unconfirmed without
buying bandwidth or publishing again. At most twenty local records remain; uncertain records
are not silently evicted. Stop disconnects requests but cannot recall public bytes, waive the
server wait or reset a dispatch claim. Revoke the app device in DBA to end saved permissions.

## Scope and verification

This protects the bounded practice credential and operation. Other account sessions, API keys,
OAuth, unlinking, account recovery and ordinary upload endpoints remain bypass paths before
account-wide protection can be offered. Real protected notes or payments still require that
binding, production acceptance and review. No Phase 2 exit or human-reach claim follows from
these automated checks. No private notes or production publishing are enabled here.

The HashBin prerequisite is `c3d8fc79d5af7991952734199f87148155ca58de` on
[`codex/p2pmfa-upload-operations`](https://github.com/curtcox/hashbin.org/tree/codex/p2pmfa-upload-operations),
including the earlier CID endpoint and wait verifier. All 1,275 HashBin unit tests pass; lint has
zero errors. Its [operation contract](https://github.com/curtcox/hashbin.org/blob/codex/p2pmfa-upload-operations/docs/upload-operations.md)
covers permanent claims, account checks, capacity and partial-failure behavior. It is not deployed.

P2PMFA tests cover exact grants and operation metadata, failed account pinning, wrong-account
recovery, lost replies, stop races, concurrent tabs and offline charge proofs. The four pinned
Workers exercise real quorum and wait, exact operation helper invitations, lost-success recovery,
one-use refusal and a session replay that cannot repeat the paid effect. Signed-check browser
acceptance runs alongside it. Real browser DBA approval and real-device acceptance remain.
