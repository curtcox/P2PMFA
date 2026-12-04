# Circle vouching for remote pairs, version 1

Status: **draft for review**. Covers offline endorsement of a remote pairing (`remote-vouched`
trust level in [`protocol-v0.md`](protocol-v0.md) §3 and [`todo/master_plan.md`](../todo/master_plan.md) §2, §4).

Two implementations check each other through [`vouch-vectors.json`](vouch-vectors.json): the
browser code in [`app/js/core/vouch.js`](../app/js/core/vouch.js) (WebCrypto) and the Python
reference in [`reference/vouch_ref.py`](reference/vouch_ref.py) (`cryptography`).

## 1. Purpose and security model

When Alice and Bob cannot meet in person, they pair at a distance (`trust = "remote"`). An active
attacker in the middle of that exchange would give Alice one `pair_id` (`pair_id_AE`) and Bob a
different `pair_id` (`pair_id_EB`), because `pair_id` commits to the full X25519 transcript.

If Carol is already paired **in person** (`trust = "in-person"`) with Alice AND **in person**
with Bob:

1. Carol verifies she is speaking to Alice (using her in-person pair with Alice) and receives
   Alice's vouch request containing `target_pair_id` and Alice's role (`"a"` or `"b"`).
2. Carol verifies she is speaking to Bob (using her in-person pair with Bob) and receives Bob's
   vouch request containing `target_pair_id` and Bob's role.
3. Carol's app checks that both `target_pair_id` values are identical and that the two roles are
   opposites (one `"a"`, one `"b"`). If the IDs differ, an attacker may be in the middle; Carol's
   app refuses to vouch.
4. Carol's app produces two separate authenticated vouch tokens: one for Alice (keyed with
   Carol's pair secret with Alice) and one for Bob (keyed with Carol's pair secret with Bob).
5. Alice and Bob each verify their own vouch token against their in-person pair with Carol.
   Only then does their remote pair move from `"remote"` to `"remote-vouched"`.

Properties:

- **No shared secret across pairs.** Carol never learns Alice and Bob's pair secret `K_AB`; she
  sees only the public 16-byte `pair_id` and roles.
- **No transitive vouching.** Only an `"in-person"` pair can issue or verify a vouch. A
  `"remote-vouched"` pair cannot vouch for a third pairing, and never replaces `"in-person"`.
- **Offline.** Vouch requests and vouch tokens travel by QR code or text over any channel.
- **Epoch bound.** The vouch key is derived from the voucher pair's current epoch secret `K_e`,
  so refreshing the voucher pair invalidates stolen old keys.

## 2. Primitives and derivation

Uses only HKDF-SHA256 and HMAC-SHA256 from [`protocol-v0.md`](protocol-v0.md) §2.

```
dir         = "a2b" if voucher has role "a" in the voucher pair, else "b2a"
vouch_key   = sub(K_e, "p2pmfa-vouch-v1 key " ‖ dir, 32)
role_byte   = 0x01 if target_role == "a", 0x02 if target_role == "b"
tag         = first 16 bytes of HMAC(
                vouch_key,
                "p2pmfa-vouch-v1 tag"
                  ‖ voucher_pair_id          (16 bytes)
                  ‖ target_pair_id           (16 bytes)
                  ‖ u64be(issued_at)         (8 bytes, Unix seconds)
                  ‖ role_byte                (1 byte)
              )
```

When verifying a vouch token received from the voucher, the recipient derives `vouch_key` using
the voucher's direction (i.e. `"b2a"` if the recipient has role `"a"`, `"a2b"` if the recipient
has role `"b"`). Tag comparison MUST be constant-time.

## 3. Message encoding

Each message is the prefix `P2PMFAV1.` followed by canonical base64url (no padding) of compact
UTF-8 JSON. Unknown or extra fields are rejected. Byte fields use canonical base64url (no padding).

### 3.1 Vouch request (`vr`)

```json
{"t":"vr","pid":"<16-byte target_pair_id>","r":"a"}
```

- `t`: `"vr"`
- `pid`: 16-byte `target_pair_id`
- `r`: `"a"` or `"b"` (the sender's role in the remote pair)

### 3.2 Vouch token (`v`)

```json
{"t":"v","pid":"<16-byte target_pair_id>","r":"a","at":1764633600,"vpid":"<16-byte voucher_pair_id>","tag":"<16-byte tag>"}
```

- `t`: `"v"`
- `pid`: 16-byte `target_pair_id`
- `r`: `"a"` or `"b"` (the recipient's role in the target remote pair)
- `at`: non-negative safe integer Unix seconds when Carol issued the token
- `vpid`: 16-byte `pair_id` of the in-person pair between Carol and this recipient
- `tag`: 16-byte truncated HMAC-SHA256

## 4. Verification rules

A verifier accepting a vouch token for `target_pair` MUST enforce all of the following:

1. `target_pair.trust` is not `"in-person"` (never downgrade an in-person pair).
2. `pid` equals `target_pair.id` and `r` equals `target_pair.role`.
3. `vpid` identifies an existing local pair `voucher_pair` with `voucher_pair.id != target_pair.id`
   and `voucher_pair.trust == "in-person"`.
4. `at <= now + 300` (at most 5 minutes of future clock skew) and `now - at <= 604800` (7 days).
5. Recomputed `tag` using `voucher_pair`'s current `K_e` and incoming direction equals `tag`
   byte-for-byte in constant time.
