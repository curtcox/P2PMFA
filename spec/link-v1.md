# Signed links, version 1 (FK2)

Draft for review, 2026-12-06. A sender makes a proof, for one paired recipient, that they
shared one document address (CID). The recipient's P2PMFA verifies it on its own screen. It
reuses the presence-v1 signing keys and message protection
([presence-v1](presence-v1.md#message-protection)) with its own label; it adds no primitive
and no service. It is separate from the FK1 spoken check ([link-check-v1](link-check-v1.md)).

A verified link says who shared this address with you. It does not say the document is safe,
and it is never a payment or DBA approval.

## Token

```
context  = ASCII("p2pmfa-link-v1") || pair_id || u64be(epoch) || direction_byte
plain    = compact ASCII JSON [cid, issued, expires], padded with ASCII spaces to 128 bytes
sig      = ECDSA-P256-SHA256(sender_private_key, context || plain), raw r || s (64 bytes)
salt     = 32 fresh random bytes; iv = 12 fresh random bytes
key      = HKDF-SHA256(K_e, salt, context, 32)
ct       = AES-256-GCM(key, iv, plain || sig, additional_data=context, tag_length=128)
token    = "P2PMFA-LINK1." || base64url(salt || iv || ct)
```

- `direction_byte` is the **sender's** outgoing direction: zero for `a2b`, one for `b2a`.
  `K_e`, `pair_id` and `epoch` are the saved pair's; the signing keys are the pinned
  presence-v1 keys (the pair must have confirmed them).
- `cid` is a canonical 256t CID: 94 characters (see link-check-v1). `issued` and `expires` are
  non-negative safe-integer Unix seconds with `issued < expires <= issued + 31,622,400`
  (366 days). The default lifetime is 30 days.
- `ct` is exactly 208 bytes, the decoded token 252 bytes, and the token 349 characters
  (canonical unpadded base64url). Every token has the same size, whatever the document.
- Fragment-carried form for kit apps: `#<CID>~P2PMFA-LINK1.<…>` (Fragment Kit N5).

## Verifying

The verifier is given a CID and a token (`#/verify-link?cid=<CID>&token=<token>`, at most 1,024
characters of fragment, only those two parameters, each once). It tries every saved pair with
confirmed signing keys, using that pair's **incoming** direction and its pinned peer key:

1. Strict decoding: prefix, canonical base64url, exact length.
2. AES-GCM opens for exactly one pair. If none opens, it also tries each pair's outgoing
   direction, only to say "You made this proof yourself". Otherwise: "Could not verify".
   (Not for you, unknown pair, a re-paired or re-keyed pair, and tampering all look alike.)
3. Canonical padding and schema; the ECDSA signature verifies with the pinned peer key.
   A failure here is "Could not verify".
4. The signed CID equals the given CID ("This proof is for a different document"),
   `issued <= now + 300` ("not valid yet") and `now < expires` ("expired").

Only then is it shown: "Signed for you by <pair name>, <trust level>, on <date>". Nothing is
stored, no history is written, and nothing is returned to any other page. A token may be
verified any number of times; it carries no request id and needs no replay state.

## Making a proof

`#/sign-link?cid=<CID>` (same parsing rules, `cid` only). The person chooses one paired
recipient with confirmed signing keys and confirms "I shared this document with <name>".
The token is then shown with a Copy button, to paste into the app they came from.

app.p2pmfa.org sends `Cross-Origin-Opener-Policy: same-origin`, so a tab another site opened
has no opener: there is no `postMessage` return in this version (the Fragment Kit's N4
fallback, paste, is the only path). Relaxing that header is an owner decision, not part of FK2.

## Implementations and vectors

`app/js/core/link-sign.js` (WebCrypto) and `spec/reference/link_ref.py` agree through
`spec/link-vectors.json`, checked by `npm test` and `npm run vectors`. The reference uses
deterministic ECDSA only so public fixtures repeat.
