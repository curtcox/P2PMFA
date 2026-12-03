# HashBin practice approvals and waits

The app’s first protected action is a clearly labelled, public HashBin practice upload.
Open **PRACTICE: approvals and waits** from the home screen (`#/practice-publish`).
The text is invented by the app: a PRACTICE heading, a fixed explanation and a random ID.
There is no free-text field and no response-note upload. Review the exact bytes before sending.

## Prepare your accounts

1. Link your own DBA account in HashBin. Fund both services as needed. DBA has separate
   enrollment/authorization fees; HashBin publishing is capped at one cent for one month.
2. In DBA, create a circle with two other approvers and a minimum fifteen-second wait. Each
   helper accepts, then the owner activates it. The app cannot read the private roster through
   DBA’s frame: check it in DBA. Copy that circle’s gate ID into the app.
3. Prepare the invented bytes. The app shows narrowed grants to copy into DBA’s **Edit the
   grants** field on the device approval page. The embedder cannot add `require` itself in
   frame v1.2; the owner adds the constraints at DBA.
4. Agree to the disclosure and sign in. Before loading the frame, the app turns off local
   background alerts: the pinned frame can replace this app origin’s earlier device credential
   when a different audience is requested. Reconnect alert routes afterwards and remove old
   service endpoints in SubEtha to stop their rent.

The returned permission must have only `hashbin:content:write`, one total use, at most $0.01
monthly spend, exactly the prepared file’s CID as its only resource, exactly the chosen gate,
at least fifteen seconds of per-grant minimum wait,
no owner alternative, no approval reuse and deny on timeout. It expires according to DBA.
The app rejects a wider or ungated permission, a missing/wildcard resource or a different CID
before sending bytes. Preparing new bytes requires a fresh matching connection. The circle’s
own quorum,
roster and weakening/recovery rules are enforced by DBA; a signing-key comparison or signed
identity answer in P2PMFA never answers the DBA gate or shortens the wait.

## Publish and recover

The local ledger commits the exact body, hash, chosen gate, consent revision and uncertainty
before making a request. Concurrent tabs cannot claim an intent twice. The CID-bound upload URL
`POST /api/content/:cid/upload?retention_months=1&max_cost_cents=1` requests one month. HashBin
evaluates that CID as the DBA writing resource and independently hashes the raw body before
any storage or publishing charge. The circle approval names the exact CID; substituted bytes
are refused, even if authorization has already consumed the permission’s one use. The frame
signs the request on DBA’s origin and
only retries responses explicitly saying `gate_pending`; it has a bounded wait of about five minutes.
Helpers answer in their own DBA dashboard. The app has no local timer that permits publishing.

A matching HTTP 201 receipt must have the expected CID, size and at-most-one-cent cost. The
app then independently reads public metadata and downloads the exact bytes from `256t.us`.
It constructs destinations from its saved CID, never a provider-supplied URL. Public reads
are bounded, anonymous, consent-guarded and reject redirects. Upload and metadata replies must
be JSON objects; malformed replies use a fixed error without provider response text. The
download is compared as raw bytes, including its exact length: text decoding cannot hide
an added UTF-8 byte-order mark. The validated intent is copied before asynchronous work,
and abort checks prevent later readback requests or success after a stop.

A lost final reply stays **unconfirmed**, including after reload or stop. The separate saved
practice action performs only GET requests; matching bytes prove public storage, while the
original charge remains unconfirmed without its receipt. A 404 does not prove failure and
never requeues an upload. HashBin's default allowance permits one public download for this
content; another read can be rate limited. A rate-limited read also stays unconfirmed and
does not buy more bandwidth or repeat publishing. At most twenty local records are kept;
uncertain ones are not silently evicted. A successful one-use permission cannot publish again. Revoke this app
credential in DBA before a later practice. Stop sharing disconnects the frame and aborts
requests, but cannot recall bytes or waive a service wait.

## Scope and verification

This is credential-path enforcement, not account-wide protection. Native HashBin API keys,
account sessions, `hashbin:session`, OAuth, unlinking and recovery remain bypass paths to
close before real protected actions are offered. The new scoped route binds its approval to
the exact content address, and HashBin checks
that the body has that address. This covers the file bytes; it does not bind every upload
parameter or supply an idempotent paid-operation ledger. The app freezes the invented body,
checks the one-use permission and price cap, and never retries an uncertain upload. Real
protected notes or payments still require account-wide binding, operation binding and
idempotency first. Do not infer Phase 2 completion from this practice.

The HashBin prerequisite is commit `a53b034bb18aaabb77c04611d41ec2517908d496` on
[`codex/p2pmfa-cid-bound-upload`](https://github.com/curtcox/hashbin.org/tree/codex/p2pmfa-cid-bound-upload).
It includes the earlier `e0871a2` wait-verifier compatibility update and adds the CID-bound
raw upload route, offline/online DBA resource matching and server-side byte substitution
checks. All 1,268 HashBin unit tests pass; lint has zero errors. Production merge/deploy is pending.

P2PMFA unit checks cover widening, timeout, gate substitution, receipt mismatch, wrong bytes,
404 and stop. Chromium checks consent, owner-alternative refusal, atomic claims, lost-reply
recovery across reload, cross-tab stops, background invalidation and the narrow-screen layout.
The four pinned local Workers additionally exercise the actual app adapter with a real circle
quorum, server wait, one-cent/one-use and one-CID permission, exact CID in each helper’s
approval request, refusal of the legacy route and another CID, matching upload receipt,
independent raw-byte
readback and a separate deliberately lost successful reply. A subsequent read hits the actual
content rate limit, stays unconfirmed and causes no extra charge. Unit regressions separately
reject injected byte-order-mark tampering. The existing checkpoint
also tests old ungated/owner-alternative credentials, fresh-request veto and delayed weakening.
No production account, live upload or real-device acceptance is claimed.
