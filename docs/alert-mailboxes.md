# Durable alert mailboxes

These local modules implement storage for the draft S2 envelope. They do not enable an online
feature, subscribe to a service, grant consent, send a message or approve an action. The optional [online setup](online-alert-setup.md) now supplies provider consent, pinned
topic-to-pair binding, encrypted practice verification and explicit foreground transport.

## Database and binding lifecycle

`presence-intents.js` reserves stable operation IDs for pending signed questions and specific
answers. Tabs share the committed envelope; a new question after an answer receives a fresh
event and cannot inherit the earlier Yes. A negative correction may be queued while an earlier
Yes is unconfirmed. It cancels queued Yes work but retains uncertainty about dispatched work;
not-me state cannot be changed back to Yes. Repeating an uncertain signed message requires an
exact read-only receipt check, never another POST. Abort and failed reservation writes prevent
late signed state/outbox commits. This uses the existing A4 format without a derivation change.

Foreground receive operations now pass their abort signal through decryption to the atomic
inbox/replay claim. A disconnect before that claim commits neither message nor replay marker.
Earlier items in a partially received batch remain durable; a later explicit read deduplicates
them and can receive the remaining items. No batch failure starts an automatic retry.

`saved-alerts.js` supplies local receiving-inbox summaries without decrypting or returning
ciphertext, topics or keys. An explicit open authenticates the saved envelope, then commits
a read mark only if the same item, pair/epoch, signing binding and abort signal are current.
Read-mark write failures suppress the opened result. Dismissal removes only ciphertext and
keeps live replay protection. These operations work offline and after sharing stops; they
never connect, grant consent, poll a provider or acknowledge anything to a sender. The short
[saved inbox](saved-inbox.md) now uses this boundary for explicit local open and dismiss actions.

`callback-outbox.js` adds a durable per-route callback reservation in `alertMeta`. It pins one
operation UUID and ten-minute event before encryption. Concurrent tabs and interrupted crypto
reuse that intent and the committed ciphertext; the ordinary atomic dispatch claim permits
only one publication. A live confirmed callback reuses its local receipt. An expired uncertain
send still blocks a fresh intent. Reservations contain no credential, key or readable message;
expired reservations and those without a route are cleaned when another callback is prepared.
This does not queue a background retry, schedule a call or change any enforced wait.

IndexedDB version 3 added `alertChannels`, `alertInbox`, `alertReplay`, `alertOutbox` and
`alertMeta`, preserving version 1 and 2 data. Mailbox writes request `durability: strict` and
resolve only at transaction completion. See the [IndexedDB transaction specification](https://www.w3.org/TR/IndexedDB/#transaction-concept).
Version 4 adds `alertPush` for explicit background consent and endpoint metadata.
Browser eviction, device loss, clearing site data and faulty hardware can still destroy data.
The app's storage-persistence request is not a backup or an exactly-once delivery guarantee.

`createAlertChannel(context)` makes an immutable local binding to a pair id, epoch, sending
direction and the current sharing revision. Its random handle and generation are local
identifiers, not credentials or consent.
The binding must match an existing saved pair and its current epoch; online setup also
verifies a practice subscription and chooses direction from trusted pairing state. No keys,
provider credentials, phone numbers, personal names or plaintext alert contents are stored in
the mailboxes. Provider-bound channels additionally store the exact topic, local account
handle, reader account id, send/receive purpose and verification receipt/time. These route
identifiers are local metadata, not encrypted secrets. The outbox also records the practice
flag for setup-proof checks. Times, state, context, a request fingerprint and opaque receipt ids are local
metadata; this is not encryption of all local metadata. The fingerprint can expose guesses
about the small set of request kinds. A channel must never be repurposed for another pair,
epoch or service destination.
Replacing it means closing it and explicitly making a new binding. At most 32 bindings exist.

Closing a channel deletes its visible inbox content and invalidates late writes. A handle
from before a full device-data wipe cannot recreate a binding. The caller must suppress a UI
result if it subsequently leaves or loses consent; storage cannot recall a returned object.

Deleting a pair, refreshing its keys or undoing a refresh retires that pair's channels and
visible inbox content in the same strict transaction as the pair change. Queued work is
cancelled; attempted work stays unconfirmed. A failed transaction changes neither the pair
nor its mailboxes. A rename preserves them. Replay markers remain until expiry, so undoing a
refresh or making another local binding cannot replay an already-received old-epoch alert.
Channel creation and all mailbox operations serialize with pair changes. A future key
ratchet must keep using this pair-store path instead of writing keys around it.

Transactions compare bindings to the sharing guard's current revision. Stopping sharing, even
in another tab, disables old bindings on their next storage access: queued work is cancelled
and uncertain work remains unconfirmed with a cancellation flag. Another grant or new binding
cannot revive old work. New incoming deliveries and late completions are rejected; stored inbox
content stays readable locally. This revision check does not grant a remote mode: all current
features other than the reviewed SubEtha setup still have no supported online mode. The provider dispatcher must also use `sharing.run`,
check its binding just before dispatch, and obey the abort signal. Suspended tabs and requests
already dispatched cannot be recalled by storage. A stop that cannot be saved cannot guarantee
propagation to another tab. Bindings from the earlier storage prototype without a sharing
revision fail closed and require new local setup.

Every mailbox transaction saves the highest device time it has observed. A backwards clock
blocks further use until time catches up or is corrected. Cleanup removes expired inbox
content and replay markers using that time. This prevents replay after expiry cleanup followed
by clock rollback, across tabs and restarts. Full site-data deletion loses that protection and
requires renewed service setup; mailbox handles alone cannot resume an old subscription.

## Inbox

`storeIncomingAlert(handle, secret, envelope)` authenticates outside the database transaction,
then commits the exact ciphertext and replay marker together before returning the event.
No plaintext, key or caller-supplied event metadata is saved. Concurrent tabs serialize the
claim. Authentication failure never consumes an id. An aborted commit rolls back both writes.
Expiry and binding are checked again after the commit; late results are rejected.

`listAlertInbox` returns unexpired encrypted entries and their local read flag. `openInboxAlert`
authenticates an already-committed entry for display without treating it as another delivery.
It checks that the binding, entry and replay marker still exist before returning. A process
exit after commit leaves the entry unread, so it can be opened on restart. Reading or marking
an entry is not an acknowledgement to a service or evidence that a person was reached.

`dismissInboxAlert` removes only the visible content. The replay marker remains until expiry,
even across a new binding for the same pair/context. Incoming data is never allowed to evict
a live marker or unread item: a full inbox (100) or replay set (1,000) rejects receipt. A
paired sender can still fill that allowance; future transport rate limits and user controls
remain necessary. Clearing the sharing journal does not clear mailboxes or replay protection.

## Outbox

`queueOutgoingAlert(handle, secret, event, {operationId})` requires a caller-held random UUID
for one intent. It seals outside the transaction, then commits one exact envelope with that
operation id. Concurrent queue calls and a lost queue reply return the same stored record.
A different request using the same id is rejected. Its SHA-256 request fingerprint is a local
consistency check, not a credential or an integrity check against someone editing site data.
No dispatch authorization is returned until the write commits. A caller must reuse the same
operation id after a lost reply and must use a new id only for a genuinely new request.

`beginOutgoingAttempt` atomically changes one queued intent to `unconfirmed`, records a new
attempt token and returns the stored envelope. Only one tab can claim it. This happens *before*
any future service request: closing or restarting the app leaves uncertainty, not a retryable
queue item. Exceptions, an expired lease, HTTP success, local expiry, cancellation and stopping
sharing do not establish that nothing arrived. There is no lease recovery or automatic retry.

`reconcileOutgoingAttempt` takes the current attempt token and an adapter-verified service
receipt or definitive absence. A confirmed delivery stores only a bounded opaque receipt id;
it means a service accepted the message, not that anyone read it. Definitive absence may
return an unexpired, uncancelled intent to the queue. Retry uses the exact envelope and the
same `operationId` as the service idempotency key. Stale or repeated completion tokens cannot
change the newer attempt. A failed terminal write leaves the earlier state unconfirmed.

This module implements storage for reconciliation, not a receipt verifier or service query.
The future adapter must ensure the service enforces idempotency and that an absence result
cannot race an outstanding request. If it cannot establish a conclusive result, the record
stays unconfirmed. Neither a timeout nor a generic HTTP error is a safe absence result.

`cancelOutgoingAlert` cancels queued work but leaves an attempted message unconfirmed with a
cancellation flag. Closing a channel does the same and rejects late completion writes. A
closed channel's unresolved record remains inspectable in `listAlertOutbox`; remote manual
reconciliation and user-driven history cleanup remain future work. No stored row itself can
send, schedule or waive a service wait.

At most 100 outbox entries exist. Capacity pressure may discard expired terminal records
(`delivered`, `cancelled`, `expired`), but never an uncertain send or a live idempotency record.
Queued messages expire after their envelope deadline. Unconfirmed messages remain unconfirmed
after expiry and can fill the outbox until resolved or all device data is deliberately wiped.
The local idempotency record is retained through its alert lifetime, not forever. Callers must
never recycle an operation id for a different intent. Full wipe removes all mailboxes and
bindings; late results cannot recreate them with the old handle.
