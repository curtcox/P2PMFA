# Circle alert envelope, version 1

Status: **draft for review**, S2 envelope format. Optional foreground SubEtha setup has
separate consent and practice verification; see `docs/online-alert-setup.md` and `STATUS.md`.
This format carries a request to call a paired person back using contact details already held
on the receiving device. It never approves an action, starts or cancels an enforced wait, or
proves that a person read it. It is separate from A4's signed presence question and answers.

## Keys and context

Use the current `K_e`, fixed 16-byte `pair_id`, epoch `e`, and pairing roles from
[`protocol-v0.md`](protocol-v0.md). Each recipient gets a separate envelope; no circle-wide
secret exists. `a2b` means A sends to B here. The receiver chooses the expected pair, epoch and
incoming direction from trusted local subscription state, never from untrusted message fields.
An old-epoch fallback is forbidden. No automatic ratchet is implemented by receiving an alert.

```
context = ASCII("p2pmfa-circle-alert-v1") || pair_id || u64be(e) || direction_byte
direction_byte = 0 for a2b, 1 for b2a
salt = 32 fresh random bytes
iv = 12 fresh random bytes
key = HKDF-SHA256(K_e, salt, context, 32)
ciphertext = AES-256-GCM(key, iv, plaintext, additional_data=context, tag_length=128)
```

HKDF uses [RFC 5869](https://www.rfc-editor.org/rfc/rfc5869).
Encryption uses [WebCrypto AES-GCM](https://www.w3.org/TR/2017/REC-WebCryptoAPI-20170126/#aes-gcm)
and Python `cryptography`, without custom primitives. The WebCrypto AES key is derived directly
as non-extractable. Fresh random salts separate message keys; fresh IVs are still mandatory.
Retry the exact stored envelope rather than generating another event or encrypting with reused
random values. Re-encryption for a retry must retain the event id so deduplication still works;
the current sealing API instead creates new events and must not be called as an automatic retry.

## Encoding

The envelope is UTF-8 JSON, at most 1,024 bytes, with exactly these fields:

```
{"type":"p2pmfa-circle-alert","version":1,"salt":"<32 bytes>","iv":"<12 bytes>","ciphertext":"<272 bytes>"}
```

Byte strings use canonical base64url without padding. Ciphertext includes the appended 16-byte
GCM tag. Field order and whitespace in the outer JSON have no meaning; extra fields are errors.
The pair, direction and epoch are implicit authenticated context and are not transmitted.

Plaintext is exactly 256 bytes: compact ASCII JSON of this array, followed by ASCII spaces:

```
["slow-down","<16 random event-id bytes as base64url>",created,expires,reason,practice]
```

Times are non-negative safe integer Unix seconds. `created < expires`, with a lifetime of at
most 600 seconds. `reason` is `asked-to-wait` or `check-failed`. `practice` is a JSON boolean
and must be prominently shown before any alert action. No names, phone numbers, URLs, request
details or free text are permitted. A receiving UI uses only fixed local wording and existing
contact details. All envelopes have equal length; services still see account, topic, timing,
delivery and subscriber metadata. Padding does not hide traffic patterns.

## Receipt and replay

Reject malformed, oversized, wrong-context or unauthenticated messages before recording an id.
After authentication, require the exact canonical plaintext representation and schema. Reject
if `created > now + 30` or `expires <= now`; clock failure leads to a failed check, never a pass.
Thirty seconds tolerates clock skew only on creation, not on expiry.

Before returning an event for display, atomically persist `(context, event_id)` until at least
`expires`. Reject duplicates, concurrent duplicates and storage failures. Recheck expiry after
the storage write. A crash after claiming can lose a visible notification; it must not replay
an old request. A failed storage write must not become a successful receipt. Persistent replay
storage and its cleanup must preserve these rules across tabs and restarts. Deleting that
storage permits replay within the remaining lifetime, so a future reset flow must revoke the
subscription or require renewed setup. The primitive requires a caller-supplied atomic `claim`
function; it does not supply that browser storage or enable a receiver by itself. The optional
[durable mailbox layer](../docs/alert-mailboxes.md) supplies atomic ciphertext/replay storage,
unread recovery and strict transaction completion without enabling a service subscription.

## Scope and limits

Shared pair keys authenticate against outsiders, including the relay. Either paired person
can derive both direction keys and fabricate a transcript. This is not a digital signature,
non-repudiation or an A4 implementation. Compromised devices and malicious paired recipients
remain threats. The envelope alone provides no service binding, consent, rate limiting, durable
outbox, lost-reply reconciliation, delivery acknowledgement or human reach. Never put keys in
Cronly or SubEtha; scheduled jobs hold ciphertext only. Late scheduled alerts expire and fail.

The Python reference and shared vectors are [`reference/circle_alert_ref.py`](reference/circle_alert_ref.py)
and [`circle-alert-vectors.json`](circle-alert-vectors.json), checked by `npm run vectors` and
`npm test`. All vector secrets, salts, IVs and event ids are public test fixtures.
