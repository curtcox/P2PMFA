# Shared-document spoken check, version 1 (FK1)

Draft for review, 2026-12-06. This profile extends the request-bound check in
[protocol v0 §5](protocol-v0.md#5-request-bound-challenge-a3) using its existing
direction keys, word list and WebCrypto HMAC-SHA256. It does not change v0 responses.
It is separate from FK2 signed-link proofs, which remain unimplemented.

## Input and derivation

A document identifier is a canonical 256t CID: 94 unpadded base64url characters
encoding six size bytes followed by a SHA-512 digest. The final character is one of
`A`, `Q`, `g`, `w` (unused bits are zero). The size is at least 64: 256t writes
content of 64 bytes or fewer inside the address with no digest. At exactly 64 bytes that is
still 94 characters and is accepted; shorter content has a shorter address, which this
profile does not take. URLs, names, padded and noncanonical forms
are refused. No document is fetched, decoded or claimed to have been inspected.

The verifier creates a fresh v0 `other` challenge: two bytes with the top two bits
set, and fourteen random remaining bits. Both devices supply the same full CID.

```
c = v0 make_challenge(other, fresh_random_2_bytes)
challenge_words = words(c)
message = ASCII("p2pmfa-link-check-v1 response") || c || ASCII(cid)
response = words(first 3 bytes of HMAC-SHA256(k_prover_to_verifier, message))
```

Lengths are fixed (label, two challenge bytes, 94 CID bytes), so concatenation is
unambiguous. The label separates this profile from ordinary v0 responses. Missing
CID, wrong challenge kind/length and invalid CID are errors. A different CID,
challenge or direction changes the authenticated message or key. This binds the
answer to the identifier, not a claimed sender name or mutable document title.

The Python reference (`reference/link_check_ref.py`) and WebCrypto implementation
(`app/js/core/link-check.js`) agree through `link-check-vectors.json`, checked by
`npm run vectors` and `npm test`.

## Human flow and limits

`#/check?cid=<CID>` and `#/check` show a local preparation screen. Only `cid` is
accepted, at most once; the entire fragment is bounded to 512 characters. An
absent CID can be entered manually. The link selects no person, provides no
challenge and requests no secret words. The user chooses a saved pair and taps
Start. There is no automatic check, answer, network request or opener reply.

The verifier tells the person the two challenge words over a call or message to
contact details already known. The prover explicitly opens **Answer a shared-link
check** from the saved pair, enters those words and the CID from their own copy,
and reviews **A SHARED LINK OR DOCUMENT** and the full CID before answering Yes.
No yields no response words. An ordinary v0 answer does not satisfy this profile.
Both devices need this profile; otherwise use another way, without downgrading.

The contact initiator proves first. The prover must not blindly copy an address
dictated by an unknown caller: that would defeat the independent document check.
An attacker can relay a challenge; the explicit sent-document question and the
existing contact rule are essential. Fourteen-bit challenge repetition and
24-bit live-guess limits are the same as v0; this is not a transferable signature,
a long-lived proof, a content-safety verdict or a payment approval. A matching
response demonstrates possession of the paired device's current secret, subject
to the saved pair's trust level.

CID and words live only in screen memory and clear on navigation, hiding or lock.
Local history records only `requestKind: shared-link` and the outcome, with staff
attribution on an office device. It records no CID or words. Nothing is sent to
the opener or any service. Production and real-device/usability acceptance remain.
