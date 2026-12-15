# P2PMFA protocol, version 0

Status: **draft for review** (2026-12-02). Covers in-person pairing (A1), rotating word codes
(A2), request-bound challenges (A3), secrets over time (A8, partly) and the paper code grid
(H2). Ids refer to [`todo/master_plan.md`](../todo/master_plan.md) §6.

Two implementations check each other through [`test-vectors.json`](test-vectors.json): the
browser code in [`app/js/core/protocol.js`](../app/js/core/protocol.js) (WebCrypto) and the
Python reference in [`reference/p2pmfa_ref.py`](reference/p2pmfa_ref.py) (`cryptography`).
`npm test` and `npm run vectors` run both. A third implementation is welcome; the vectors are
the contract.

The same protocol in Internet-Draft form, with requirement language, is
[`draft-p2pmfa-word-checks-00.md`](draft-p2pmfa-word-checks-00.md). This file stays
authoritative.

The separate [shared-document check profile](link-check-v1.md) binds a full CID to a
spoken response using these direction keys. It leaves the v0 formulas below unchanged.

## 1. Goals and non-goals

- Two people who met in person can each prove to the other, later and over any voice or text
  channel, that they hold the device paired at that meeting.
- Each direction has its own codes, so neither person can produce the other's.
- A request-bound challenge shows the prover what kind of request is being checked, so a
  scammer who relays the challenge to the real person exposes the relay.
- Everything works offline. No server, account or network is involved in this version.
- Non-goal: proving a *face or voice*. The protocol proves possession of a paired device. The
  procedures (P1–P3) cover the rest.
- Non-goal: protecting against a person whose unlocked phone is in the attacker's hands. The
  app asks for device unlock where the platform allows; revocation is a re-pair.

## 2. Primitives

Only standard primitives, from reviewed libraries.

| Name | Definition |
|------|-----------|
| `X25519(priv, pub)` | RFC 7748. An all-zero output (low-order point) is an error. |
| `SHA256(x)` | FIPS 180-4. |
| `HKDF(ikm, salt, info, L)` | RFC 5869 with SHA-256. An absent salt means 32 zero bytes (an empty salt is equivalent). |
| `sub(K, info, L)` | `HKDF(K, absent, info, L)`. |
| `HMAC(k, x)` | RFC 2104 with SHA-256. |
| `u64be(n)` | 8-byte big-endian unsigned integer. |
| `‖` | Byte concatenation. |
| `"..."` | ASCII bytes of the label, no terminator. Labels start with `p2pmfa-v0 `. |
| `words(bytes)` | One word per byte from [`wordlist.txt`](wordlist.txt) (256 words, index = byte value). The file's SHA-256 is `6a46068a2f0b7210f883a01377d202cceeaa297a621f472dc21ded945f6447a2`. |

Words are compared case-insensitively. Implementations accept extra spaces and punctuation
between words when they are typed.

## 3. Pairing (A1)

Two devices, A (the one that starts) and B, exchange three messages, normally as QR codes shown
and scanned in person.

```
A: priv_a, pub_a = X25519 key pair; n_a = 16 random bytes
B: priv_b, pub_b = X25519 key pair; n_b = 16 random bytes

M1  A → B : commit = SHA256("p2pmfa-v0 commit" ‖ pub_a ‖ n_a), name_a
M2  B → A : pub_b, n_b, name_b
M3  A → B : pub_a, n_a
B checks commit; on mismatch it stops and shows "pairing failed, start again".

Z   = X25519(own private, other public)                      (equal on both sides)
T   = SHA256("p2pmfa-v0 transcript" ‖ pub_a ‖ n_a ‖ pub_b ‖ n_b)
K0  = HKDF(Z, T, "p2pmfa-v0 pair secret", 32)
pair_id  = sub(K0, "p2pmfa-v0 pair id", 16)
confirm  = words(sub(K0, "p2pmfa-v0 confirm", 3))            (3 words)
```

Both screens show the three confirmation words. The two people read them aloud to each other
and each taps "they match" only if they do. Only then is the pair saved.

**Why the commitment.** A sends a commitment to its key before it sees B's key, and B sends its
key before it sees A's. Neither side, nor anyone in the middle, can try many keys to steer the
confirmation words toward a match, so three words (24 bits) give a one-in-16-million chance per
attempt to an attacker in the middle, and a failed attempt is visible to both people.

**Trust level.** The app records how the messages travelled: all three by camera, in the same
room, is `in-person`. Any message pasted as text is `remote`. Remote pairs are labelled lower
trust wherever the pair is shown. (`remote-vouched`, with a circle member's endorsement, comes
with circles in Phase 2.)

**Names** are what each person typed for themselves. The receiving person can rename the pair;
names are display only and never enter a derivation.

### 3.1 Message encoding

Each message is the prefix `P2PMFA0.` followed by base64url (no padding) of UTF-8 JSON. Unknown
fields are ignored. Byte fields are base64url.

| Message | JSON |
|---------|------|
| M1 | `{"t":"m1","c":<commit>,"name":<string ≤ 40 chars>}` |
| M2 | `{"t":"m2","pub":<pub_b>,"n":<n_b>,"name":<string ≤ 40 chars>}` |
| M3 | `{"t":"m3","pub":<pub_a>,"n":<n_a>}` |

## 4. Everyday codes (A2)

```
k_a2b = sub(K, "p2pmfa-v0 dir a2b", 32)      A proves to B
k_b2a = sub(K, "p2pmfa-v0 dir b2a", 32)      B proves to A
w     = floor(unix_seconds / 300)
code(k, w) = words(first 3 bytes of HMAC(k, "p2pmfa-v0 code" ‖ u64be(w)))
```

Each screen shows "Say to them" (own direction) and "They should say" (the other direction). A
verifier accepts windows `w-1`, `w` and `w+1`, so a code stays good for 10–15 minutes and
tolerates five minutes of clock drift. Everyday codes are for routine checks; anything risky uses
§5.

The rule in procedure P2 applies: **whoever made contact proves first.** A person who was called
never reads out their own code first.

## 5. Request-bound challenge (A3)

For a risky request. The verifier chooses what kind of request this is:

| kind | value | Prover's screen says |
|------|-------|----------------------|
| money | 0 | They are checking a request for MONEY |
| secret | 1 | They are checking a request for a CODE or PASSWORD |
| pickup | 2 | They are checking a request to COME AND GET YOU or meet |
| other | 3 | They are checking some other request |

```
r     = 14 random bits
c     = 2 bytes: (kind << 6 | high 6 bits of r), low 8 bits of r
challenge words = words(c)                                       (2 words)
response(k_prover_to_verifier, c) = words(first 3 bytes of HMAC(k, "p2pmfa-v0 response" ‖ c))
```

The verifier says the two challenge words. The prover types them; the prover's app shows the
kind of request in large type **before** it shows the three response words, together with "If
you did not ask them for this, do not read these words. Call them back." The verifier's app
checks the response.

The response key is the prover's own direction key, so a challenge cannot be reflected back to
the verifier. There is no time input: the verifier's fresh randomness prevents replay, and the
check works with wrong clocks. With 14 random bits, a scammer who stockpiles responses has a
one-in-16,384 chance that a future challenge of the same kind repeats one; the 24-bit response
must still be guessed otherwise.

**Relay.** A scammer posing as B to A cannot answer without B. If the scammer gets B on another
line and passes along A's challenge, B's screen shows the kind of request A is checking, which B
did not make. If B follows P2 (B was contacted, so the caller proves first), the scammer must
produce A's code to B, which needs A, who is waiting for B's answer: the relay deadlocks.

## 6. Secrets over time (A8)

```
K_{e+1} = sub(K_e, "p2pmfa-v0 ratchet", 32)
```

All derivations in §4–5 use the current epoch's `K_e`. `pair_id` is fixed from `K0`.

Version 0 moves forward only when the two people do it together: both tap "Refresh our codes",
each app shows `confirm(K_{e+1}) = words(sub(K_{e+1}, "p2pmfa-v0 confirm", 3))`, and each person
taps "they match". Old `K_e` is then deleted, so a backup or a stolen copy of an old device stops
producing valid codes. Automatic forward movement after each online contact needs a network
channel and comes in a later version.

Storage: `K_e` is held as a non-extractable key where the platform supports it (WebCrypto
`CryptoKey` with `extractable: false`, stored in IndexedDB). The spike in
[`docs/spikes/web-key-storage.md`](../docs/spikes/web-key-storage.md) records what each browser
actually guarantees.

## 7. Paper code grid (H2)

For a person with no smartphone. The other person's app makes a random 32-byte grid secret `G`
and prints a grid. The app keeps `G` and remembers which cells were used.

```
grid_id      = hex(first 4 bytes of HMAC(G, "p2pmfa-v0 grid id"))     printed on the sheet
cell(r, c)   = words(first 2 bytes of HMAC(G, "p2pmfa-v0 grid" ‖ byte(r) ‖ byte(c)))
rows A–F (r = 0..5), columns 1–6 (c = 0..5)
```

The app picks an unused cell ("read me row C, column 4"), checks the two words, and marks it
used. To prove themselves to the paper holder, the app holder reads the cell the paper holder
names; the paper holder checks it and crosses it out. Each cell is used once. A new sheet has a
new `G` and a new `grid_id`.

Two words are 16 bits: one guess in 65,536 per check, which is adequate for a single spoken
attempt after which a wrong answer starts the slow-down procedure.

## 8. Security notes and open questions

- Words carry 8 bits each. Three-word codes and responses give 24 bits; the only attack is a
  live guess, and a failed check is visible.
- The protocol says nothing about the channel the words travel over. That is deliberate: the
  check works on a landline, a video call, or in person.
- In-person pairing needs no PAKE. Remote pairing with a PAKE (A6, CPace) is deferred until an
  audited library exists; see [`docs/spikes/cpace.md`](../docs/spikes/cpace.md).
- This derivation is not compatible with Signet's. Master plan D1 (taken 2026-12-15) keeps this
  spec independent and asks Signet's maintainer whether a shared profile is worth defining.
- Review requested: the commitment construction, the 14-bit challenge randomness, and the 24-bit
  confirmation length.
