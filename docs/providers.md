# Phase 2 provider adapters

The app now offers explicit, tab-only SubEtha setup for each saved pair. See
[online alert setup](online-alert-setup.md) for the token, private-topic, practice and stop
contracts. No token or production account is configured by this repository. Opening a page
sends nothing. Cronly practice reminders have separate setup and consent; see
[reminders](reminders.md). The browser flow uses the pinned DBA signing frame rather than
app-held Cronly tokens. Local integration maps canonical service URLs to isolated Workers
with invented credentials.

## HTTP boundary

`providers/http.js` permits only the fixed HTTPS SubEtha and Cronly origins. Each request runs
through the sharing guard and journal; authorization is acquired per request and never saved.
Requests omit ambient cookies and referrers, reject redirects, disable caching and stop at ten
seconds. Abort signals cover authorization, fetch and bounded body reads. The reader rejects
oversized, malformed and non-JSON replies; errors omit provider response text and credentials.
No request is retried automatically. A stop cannot recall an accepted request.
Request JSON bytes and accepted HTTP statuses are captured before consent journaling or
authorization yields. Later edits to caller-owned objects cannot change a pending request.
JSON replies and every NDJSON inbox frame must be objects; null, scalars and arrays fail closed.

## SubEtha acceptance receipts

The adapter pins the named account handle and one namespaced topic. It checks `/v1/whoami`
before an operation and refuses an account change. Only the topic owner may publish through
this adapter. Private-topic policy and paired receipt verification are handled by
`online-alerts.js` and `providers/subetha-setup.js`; the adapter never creates a topic, adds a reader or enables a transport.
Its message route permits only live browser transports, excluding SMS and voice.

The message contains the exact encrypted S2 envelope, public queue/expiry times, topic and a
deterministic ULID. The ULID encodes queue milliseconds in 48 bits and the first 80 bits of
SHA-256 of the ASCII random operation UUID. It is an identifier, not a signature or secret.
The operation UUID is also the `Idempotency-Key`; retries must retain the exact stored
envelope and metadata. Actions, links, attachments and titles are not allowed.

`publish` verifies the exact POST response and independently reads the stored message through
the authenticated topic inbox. `reconcile` performs only account and inbox reads. Both match
topic, identity, ciphertext, times, event type and route. Duplicate or conflicting receipts
fail closed. Every inbox read, including publish readback and reconciliation, rejects batches
over 200 frames and message frames for another topic. Publication snapshots its encrypted bytes,
times and operation UUID before any asynchronous work so the idempotency key cannot drift.
A lost reply can be reconciled by exact stored readback. A missing message, empty
inbox, expiry, 404, network error or HTTP success alone never proves absence. No automatic
retry or `absent` result is offered by this adapter. `poll` verifies the pinned reader account,
reads bounded topic messages (at most 200 items), rejects topic mismatches and skips non-message
frames.

`app/js/alert-dispatch.js` joins the durable local mailboxes (`alert-outbox.js`, `alert-inbox.js`)
to a SubEtha adapter without granting consent or adding a network path of its own:
`dispatchOutgoingAlert` commits `unconfirmed` before calling `publish`, `reconcileOutgoingAlert`
confirms an uncertain attempt by readback without re-posting, and `receiveIncomingAlerts` skips
replayed, expired or malformed envelopes while failing closed on channel revocation, clock
rollback, capacity limits or abort signals.

A receipt establishes service acceptance into retained topic storage, not a human read,
push delivery, approval, DBA gate decision or enforced wait. SubEtha is trusted to report
storage honestly; this is authenticated API evidence, not a signed public receipt. The S2
ciphertext separately authenticates to its paired recipient. Retention, deletion and bounded
reads can make a real acceptance impossible to confirm; leave it unconfirmed.
Signed-message recovery selects the exact saved outbox ID, original sending route and signing
binding. Callback receipts or another question's message cannot satisfy that check. A verified
service receipt remains separate from the peer's signed answer and any protected approval.

## Cronly one-shot reminders

`providers/cronly.js` pins one named job and a bounded `maxLimitMicrodollars` price cap.
`quote` requests a `dry_run=1` quote and refuses quotes above the cap. `schedule` sends the
operation UUID as `Idempotency-Key` alongside the reviewed `definition_hash` and price limit,
then independently reads back the created one-shot record. Both receipts must contain the
reviewed definition hash, exact execution limit and numeric UTC milliseconds returned by the
service; missing fields fail closed. Results preserve `dispatching`, `dispatched`, `refused`
and `needs_attention` rather than presenting them as newly scheduled reminders.

`reconcile` recovers a lost scheduling reply by sending the **same** request, operation UUID
and authorization identity to `dry_run=1`. The service checks the original input as well as
the time, definition and price limit before returning an existing record; independent GET
readback is still required. This never creates or re-arms a reminder. A fresh quote or a
missing readback means `unknown`, so no automatic scheduling retry follows. Unknown expired
intents may be refused by the service's future-time check and remain unconfirmed. Keep the
exact request and credential identity for recovery; metadata reads alone cannot verify input.

`status` maps 404 to `unknown`
because absence never proves an earlier attempt did not run. `cancel` first verifies the
existing reminder before sending `DELETE`. Both the DELETE receipt and an
independent readback must preserve that reminder's definition hash, execution time and price
limit, and show `state === 'cancelled'` before reporting success. An unverifiable existing
record prevents a cancellation request.
Status and cancellation capture the original receipt expectations before their first await.
After dispatch starts, receipts must carry a bounded run identity. Independent readback and
later status checks preserve that identity, reject a return to scheduled/cancelled after
dispatching, and preserve terminal states. A run id proves only Cronly's dispatch claim;
it is not a SubEtha storage receipt or proof that a person received anything.
Scheduling or cancelling a Cronly reminder never starts, extends or cancels a DBA wait.

`providers/cronly-setup.js` adds a read-only review boundary for a dedicated job/action with
the same name. It requires a one-shot-only job, no retries, at most a one-cent monthly job
budget, and a fixed non-redirecting JSON POST to SubEtha using the job's DBA credential.
Only the encrypted `subetha_message` input can become its body. Scheduling and cancellation
quotes must include a fee of at most one cent. Later status/cancellation reads can be pinned
to the original definition, price and execution time. The DBA frame now supports Cronly;
requested permissions cover account summary and read/run on that exact job/action, with no
definition changes, account session or secret access. The separate reminder screen joins
this boundary to durable intents, explicit price review, scheduling, status recovery and
cancellation. The inspected job/action fingerprint must match the dry-run quote before
scheduling; the service checks it again when scheduling and at execution.

## Private subscription checks

`providers/subetha-setup.js` reads the authenticated owner identity and authoritative topic
metadata. A dedicated namespaced sender topic must be private, have exactly the selected
reader account id, no additional publishers or email senders, only the poll transport,
600-second retention and a per-message price cap of at most 10,000 microdollars. It never
changes a topic policy. Receiver credentials need only subscribe permission; they cannot
inspect another account's private topic policy. The online setup therefore also verifies
an encrypted practice receipt and compare the topic and receipt with the paired person.
Local channels can pin this provider binding; their direction must match the saved pair role.
The setup screen obtains separate online consent before using this infrastructure.

## DBA signing frame

`saved-route-session.js` reconnects only a currently verified saved route for the named
person and direction. It accepts no new topic or policy. Its foreground DBA approval is
limited to that topic and ten cents per month per permission group. Receiving requests
subscribe permission only, without publishing or notification-management permission; background
setup remains separate. A replaced device approval can still invalidate earlier background
registrations, which the existing review marks locally for attention.
Foreground connections also validate the approved audience, action/resource lists and budget
against the exact request before making a provider request. Wider or missing scopes/caps fail
closed, even if the signing frame reports a successful connection.

`providers/dba-frame.js` implements the pinned v1.2 MessagePort client. The inert iframe
template is activated only by a future explicit sign-in action, after consent. Exact origin,
release and embedder binding, visible approval panels, response bounds, aborts and disconnect
are checked locally. The frame keeps device keys, credentials and DPoP proofs on DBA's origin.
The provider HTTP boundary can use signed transport instead of receiving an authorization
header; it applies the same per-request consent and receipt checks. The online screen joins explicit device sign-in; receiver-owned inboxes can separately opt into background alerts (`docs/background-alerts.md`).
