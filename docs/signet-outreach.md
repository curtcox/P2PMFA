# Message to Signet's maintainer

Status: **sent 2026-12-31** as https://github.com/digital-grease/signet/issues/66 (master plan D1, taken 2026-12-15).
Signet's README welcomes issues, so a GitHub issue at https://github.com/digital-grease/signet
is the natural place. It is public.

Rule for us: do not copy Signet's AGPL code into this MIT repository. A shared profile must be
written as a specification with test vectors, and each project implements it separately.

## How the two compare

Read from Signet's public wire-format document and source on 2026-12-15 (v0.5.0 beta). Check
again before relying on it.

| | Signet | P2PMFA v0 |
|---|---|---|
| In-person exchange | X25519, three QR codes, commit then reveal | The same shape |
| Pairing check | 4 BIP-39 words, through HKDF and Argon2id | 3 words from our 256-word list, through HKDF |
| Everyday words | 4 BIP-39 words (44 bits), every 30 seconds, ±1 window | 3 words (24 bits), every 5 minutes, ±1 window |
| Derivation | HKDF-SHA-256 for each window | A direction key from HKDF, then HMAC-SHA-256 for each window |
| Direction | Role from comparing the public keys | Role from who started pairing |
| Platform | Android app | Web app |

So neither can check the other's words today, and a pair made in one cannot be used in the other.

## The message

**Title:** Would a shared code profile with another app interest you?

> Hello,
>
> I work on P2PMFA, an MIT-licensed web app with the same core idea as Signet: two people pair in
> person by QR code, then check each other later with rotating words. It is at
> https://github.com/curtcox/P2PMFA and the protocol is in `spec/protocol-v0.md`.
>
> Our pairing steps look alike: X25519, a commitment first, and words read aloud. The messages,
> labels, word lists and time windows differ, so someone using Signet and someone using P2PMFA
> cannot check each other.
>
> Would you be open to a small shared profile, so that an Android user of Signet could pair with
> someone using a browser on another phone? I picture a short specification with test vectors that
> each project implements on its own, as an extra option beside what each does now. I am not asking
> for code or a licence change, and no Signet code has been copied into P2PMFA.
>
> Questions that would need answers first:
>
> 1. Pairing messages and transcript: is there one format both could accept?
> 2. The pairing check uses Argon2id in Signet. Browsers have no built-in Argon2id, and we use only
>    built-in cryptography. Would a check without it be acceptable to you in a shared profile?
> 3. Words: which list, how many words, and how long should a window last? We chose long windows
>    and short words for people over 70 on a phone call.
>
> If this does not fit your plans, that is fine, and I would still welcome any criticism of our
> spec. Neither project has had an external review that I know of.
>
> Thank you for publishing Signet.

## After a reply

Any shared profile is a protocol change: it needs its own spec, Python reference and vectors in
one commit, and should wait for the external review (D8).
