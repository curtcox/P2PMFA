# Signed side-channel presence, version 1 (draft)

This draft adds A4 to the existing paired-device protocol. It is not external review or proof
of a face, voice or the person's freedom from coercion. A signed **yes** is not payment
approval or a DBA gate answer. **Not me** warns both participants; no reply means slow down.
The question always names a request kind (money, code/password, pickup/meeting, other), and
never offers a bare approval button. Names and free text are not sent.

## Independent signing keys and explicit pinning

Each pair/device generates a separate non-extractable ECDSA P-256 private key with WebCrypto.
It does not reuse the pairing X25519 key and is not derived from the shared secret. A peer
can derive shared encryption keys but cannot sign with the other person's private key.
WebCrypto signatures are 64-byte IEEE P1363 `r || s`, with SHA-256. Python uses `cryptography`
and converts DER with its standard `decode_dss_signature`/`encode_dss_signature` helpers.
See [WebCrypto ECDSA](https://www.w3.org/TR/webcrypto-1/#ecdsa) and
[cryptography ECDSA](https://cryptography.io/en/stable/hazmat/primitives/asymmetric/ec/).

An existing pair must explicitly bind the new public signing keys in person or on a trusted
callback after checking rotating words. No key from a provider/message is trusted automatically.
The exchanged offer is `P2PMFA-A4KEY1.` plus base64url of compact UTF-8 JSON:

```
[hex(pair_id), epoch, direction, base64url(public_key_65_bytes), base64url(mac_32_bytes)]
info = ASCII("p2pmfa-presence-key-v1") || pair_id || u64be(epoch) || direction_byte
k = HKDF-SHA256(K_e, absent_salt, info, 32)
mac = HMAC-SHA256(k, uncompressed_SEC1_P256_public_key)
```

The offer's context must exactly match the saved pair, epoch and incoming direction. Import
validates the curve point; the pair-authenticated MAC rejects outside substitution. Offers
contain public metadata, not the pair secret or private signing key. On both devices compare:

```
words(first 3 bytes SHA256(ASCII("p2pmfa-presence-confirm-v1") || pair_id || u64be(epoch)
                         || public_key_A || public_key_B))
```

Role order is pairing A then B. The MAC authenticates the exchange against outsiders; the
three-word comparison confirms both devices selected the same keys. Confirming a new binding
retires old online channels. Key refresh, rollback or re-pairing requires setup again; no old
signing-key or epoch fallback is permitted. Pinning must be an explicit human action; a party
who controls a device or its local database is outside this guarantee. This is not a public
identity certificate or non-repudiation of the original manual key-binding ritual.

## Message protection

```
context = ASCII("p2pmfa-presence-v1") || pair_id || u64be(epoch) || direction_byte
plain = compact ASCII JSON of the array below, padded with ASCII spaces to 512 bytes
sig = ECDSA-P256-SHA256(sender_private_key, context || plain), raw r || s (64 bytes)
salt = 32 fresh random bytes; iv = 12 fresh random bytes
key = HKDF-SHA256(K_e, salt, context, 32)
ciphertext = AES-256-GCM(key, iv, plain || sig, additional_data=context, tag_length=128)
```

Direction byte is zero for `a2b`, one for `b2a`. The pinned **peer public key**, not any key
inside the message, verifies an incoming signature. Ciphertext is exactly 592 bytes. The outer
JSON has exactly `type: "p2pmfa-presence"`, `version: 1`, `salt`, `iv`, `ciphertext`, using canonical
base64url. Maximum UTF-8 envelope size is 1,024 bytes. This is separate from S2 circle alerts.

The nine-field plaintext array is:

```
[phase, id, created, expires, kind, decision, request_id, request_digest, practice]
```

- Phase is `question` or `answer`; id is 16 random bytes as base64url.
- Created/expiry are non-negative safe integer Unix seconds. Lifetime is at most 120 seconds;
  creation may be at most 30 seconds ahead, and expiry is strict.
- Kind is `money`, `secret`, `pickup` or `other`; practice is a JSON boolean.
- Questions have null decision/request_id/request_digest.
- Answers have decision `yes` or `not-me`, the original question id, and its digest:
  `SHA256(question_context || compact_question_array)` as canonical base64url (32 bytes).

Answer state must match the locally stored original question's pair, current key binding,
epoch, opposite direction, kind, practice flag, id and digest. Its expiry cannot exceed the
question's expiry. A late answer never changes no-answer into success. Not-me is terminal and
cannot be replaced by yes. Publishing or reading a receipt is not an answer.

Decrypt, validate canonical padding/schema and verify the signature before claiming an event
id. A caller must atomically claim `(context,id)` and apply request/reply state before display.
The callback receives the authenticated event; storage failure, stop, binding/key change,
capacity limits or replay reject it. Retain replay protection until expiry. Recheck currentness
after committing. Signed questions/answers are never DBA approvals and never shorten a wait.

## Implementations and vectors

`app/js/core/presence.js` uses WebCrypto. `spec/reference/presence_ref.py` independently derives
offer/encryption keys, signs, encrypts, opens and verifies the shared `presence-vectors.json`.
The reference uses library-provided deterministic ECDSA only to keep public fixtures repeatable;
production WebCrypto signatures use its own randomness. `npm test` and `npm run vectors` check
both implementations. No derivation in protocol-v0 or circle-alert-v1 is changed.
