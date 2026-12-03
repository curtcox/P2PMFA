# Durable alert mailboxes

These local modules implement storage for the draft S2 envelope. They do not enable an online
feature, subscribe to a service, grant consent, send a message or approve an action. Provider
setup, verified topic-to-pair binding, consent, a transport adapter and the alert UI remain.

## Database and binding lifecycle

IndexedDB version 3 adds `alertChannels`, `alertInbox`, `alertReplay`, `alertOutbox` and
`alertMeta`, preserving version 1 and 2 data. Mailbox writes request `durability: strict` and
resolve only at transaction completion. See the [IndexedDB transaction specification](https://www.w3.org/TR/IndexedDB/#transaction-concept).
Browser eviction, device loss, clearing site data and faulty hardware can still destroy data.
The app's storage-persistence request is not a backup or an exactly-once delivery guarantee.

`createAlertChannel(context)` makes an immutable local binding to a pair id, epoch and sending
direction. Its random handle and generation are local identifiers, not credentials or consent.
The future setup must choose those values from trusted pairing/subscription state. No keys,
provider credentials, addresses, topic names, names or plaintext alert contents are stored in
the mailboxes. A channel must never be repurposed for another pair, epoch or service destination.
Replacing it means closing it and explicitly making a new binding. At most 32 bindings exist.

Closing a channel deletes its visible inbox content and invalidates late writes. A handle
from before a full device-data wipe cannot recreate a binding. The caller must suppress a UI
result if it subsequently leaves or loses consent; storage cannot recall a returned object.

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
