# Optional browser alert setup

This build can use a person's own SubEtha account with an explicitly entered token. Open a
paired person's page and choose **Set up optional online alerts**. It does not deploy or
configure a production account. Tab-only tokens remain available. [DBA device sign-in and background alerts](background-alerts.md)
now add a separate opt-in flow; no production account is configured.

For original poll-only token routes, there is no background subscription: the receiving person must keep the page visible and tap
**Check for alerts now**. There is no push, SMS, email, voice escalation or two-minute reach
guarantee. The slow-down button still sends nothing automatically. An alert neither proves
identity nor approves a request or starts/cancels an enforced wait.

## Prepare each direction

Once a sending route is verified, [the short callback page](callbacks.md) is available from
**Slow down** and the paired person's page. It reuses the saved route with separate consent,
connection and send actions. Full setup is still required before that route can be offered.

Do this on a quiet day together in person or on a trusted callback. Check rotating words,
then read the exact sender topic and receiver account ID to each other. Do not take these
values from an unexpected message. Each direction needs its own dedicated sender-owned topic;
never use a shared circle topic, a public topic or a secret-by-name `t_` topic.

The receiving person reads their `acct_...` account ID from their own SubEtha console. The
sender configures a namespaced topic such as `@sender/p2pmfa_sam` with this policy in SubEtha:

```json
{
  "public_read": false,
  "public_publish": false,
  "allowed_readers": ["acct_RECEIVERS_ACTUAL_ACCOUNT_ID"],
  "allowed_publishers": [],
  "allow_transports": ["poll"],
  "retention_s": 600,
  "max_cost_per_message_micros": 10000
}
```

The app reads back these settings and refuses extra readers/publishers, inbound email,
non-poll delivery, longer retention, paused topics or a missing/higher message price cap.
It never changes provider policy, creates topics or adds subscribers. The owner account is
always able to access its own topic. The price cap is one cent per message; account checks,
inbox reads and service logs have the provider's own charges/retention. Set token spending
limits as well. Provider metadata is authenticated API evidence, not a signed public proof.

Create short-lived tokens with small spending limits in SubEtha. The sender needs `topics`,
`publish:@sender/p2pmfa_sam` and `subscribe:@sender/p2pmfa_sam`; the receiver needs only
`subscribe:@sender/p2pmfa_sam`. SubEtha's `topics` permission applies to the account's topics,
not only this one. Do not use an account admin token. The app does not introspect token scopes;
the service enforces them. The token path uses no DBA credential. The separate signing-frame path keeps it on DBA’s origin.

## Consent and practice

Both people read the full disclosure, agree to requests using their own account, and confirm
the trusted comparison. Only then does entering a token and tapping the account-check button
make requests. Merely opening a page or selecting a saved route sends nothing.

The sender sends an explicitly labelled practice alert. A deterministic message receipt is
shown only after exact POST validation and independent stored-message readback. Read that
receipt to the receiving person over the trusted channel. They enter it and tap **Read and
verify this practice**. Setup selects exactly one message with that receipt on the selected
topic, authenticates it with this pair's current key, epoch and incoming direction, and commits
ciphertext plus replay protection before marking the local route verified. Wrong keys,
reflections, duplicates/conflicts and ordinary alerts cannot establish practice verification.
A crash between inbox commit and verification can reopen the exact stored practice safely.

The receiver reads the receipt back after opening it. The sender explicitly confirms that
human check before the sending route becomes ready. A sender's service receipt alone cannot
prove the receiver opened it. The manual topic comparison is part of the binding: the alert
format does not cryptographically include the topic name and relays can copy ciphertext.
The practice does not implement A4 or authenticate a future risky request.

A channel pins topic, local account handle, chosen reader, pair, epoch, direction and stop
revision. The dispatcher rejects a different adapter before any request. Every later send
rechecks the private topic policy; every provider operation checks the pinned account handle.
The receiver cannot inspect another account's private policy and relies on the sender's
checks plus the trusted topic comparison and encrypted practice. Policy can change between
checks; this is not permanent account-wide service protection.

## Token, stop and recovery behavior

Verified receiving routes can also use [the short receiving page](receiving.md), linked from
the paired person's page and saved inbox. It separates consent, connection and a one-time
inbox check, then points to the local inbox for explicit reading. Background setup stays here.

Real callback requests share one durable intent on a route during its ten-minute lifetime.
Repeated taps or concurrent tabs cannot publish that callback twice. A confirmed live request
returns its saved receipt; uncertainty requires a separate read-only check, including after
the message expires. Practice alerts and signed questions keep their separate flows. The
callback-only recovery operation excludes practice and signed-message receipts.

Tokens live only in the visible setup page's memory. They are never saved, put in a URL,
written to the sharing journal or sent to another provider. Leaving, hiding, locking,
reloading, page closure and stopping sharing disconnect the session and abort pending work.
Reopen setup and enter a token again to use a saved route. A saved route stores no credential
and opening it does not reconnect. Consent grants permit requests, not a live connection.

Stopping changes the sharing revision across tabs and invalidates old channels; regranting
consent cannot revive them. Key refresh, pair deletion and removing a route also retire it.
A stopped or failed send may already have reached SubEtha. The outbox commits uncertainty
before dispatch. **Check the previous send** reconciles by reads only, never an automatic POST
retry. If an unsent row is stranded, use a fresh route; do not silently reuse its intent.

Saved current inbox alerts remain readable locally, without a token or network, including
after stop. Expiry and replay rules still apply. Removing a local route does not revoke a
provider token or remove service-side reader access; do those separately in SubEtha. Stopping
app sharing never removes DBA waits, approvals or independent Cronly scheduled work.

## Verification and deployment

Unit tests cover provider policy and account substitution. Chromium tests exercise real app
screens, two isolated paired browsers, encrypted practice, explicit consent, wrong keys and
reflection, token clearing, saved-route recovery and offline inbox access after stop. Additional cases
cover read-only lost-reply reconciliation, interrupted receiver setup, cross-tab late-reply
fencing, policy/account changes, key refresh, hidden-page setup and atomic proof expiry. Mock
provider traffic tests the browser flow; the pinned local Worker checkpoint separately checks
the actual SubEtha topic-policy and receipt contracts. Neither uses production credentials.
Real-phone checks and the staged human-reach exercise remain owner work. This change is not
itself a deployment, and no production account has been configured.
