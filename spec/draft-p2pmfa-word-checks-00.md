---
title: "Spoken Word Checks Between Two People Who Paired In Person"
abbrev: "P2PMFA Word Checks"
docname: draft-p2pmfa-word-checks-00
category: info
submissiontype: independent
ipr: trust200902
area: Security
keyword:
  - impersonation
  - voice cloning
  - out-of-band verification
  - short authentication strings
stand_alone: yes
pi: [toc, sortrefs, symrefs]

author:
  - name: P2PMFA project
    organization: P2PMFA
    uri: https://p2pmfa.org

normative:
  RFC2104:
  RFC2119:
  RFC4648:
  RFC5869:
  RFC7748:
  RFC8174:
  RFC8259:
  FIPS180-4:
    title: "Secure Hash Standard (SHS)"
    author:
      org: National Institute of Standards and Technology
    date: 2015-08
    seriesinfo:
      FIPS: 180-4

informative:
  RFC6238:
  RFC9382:
  I-D.irtf-cfrg-cpace:
  P2PMFA-SPEC:
    title: "P2PMFA protocol, version 0"
    target: https://github.com/curtcox/P2PMFA/blob/main/spec/protocol-v0.md
    date: 2026-12-02
---

<!--
  Status in this repository: a standards-track-shaped write-up of spec/protocol-v0.md
  (master plan Phase 6). It is not submitted anywhere. If this file and protocol-v0.md ever
  disagree, protocol-v0.md and spec/test-vectors.json are authoritative and this file is the
  bug. The vectors in Appendix A are checked by tests/unit/draft-vectors.test.js.
  Format: kramdown-rfc markdown.
-->

--- abstract

This document specifies a small protocol that lets two people who met in person later prove to
each other, over any voice or text channel, that each still holds the device paired at that
meeting. Pairing uses a committed X25519 exchange confirmed by three spoken words. Afterwards
each direction derives its own short, time-windowed word codes, and a verifier can issue a
two-word challenge that tells the prover what kind of request is being checked, which exposes a
relaying impersonator. The protocol needs no server, account or network after pairing, and
includes a paper fallback for a person without a smartphone. It targets impersonation by voice
cloning and social engineering of family members and colleagues; it does not prove a face or a
voice.

--- middle

# Introduction

Fraud that impersonates a known person, such as a relative in an emergency or a manager asking
for a payment, succeeds because the victim checks the voice, face or writing style, all of which
can now be synthesised. One-time passwords {{RFC6238}} and password-authenticated key exchange
{{RFC9382}} protect logins to machines; people need a check that survives a phone call with a
frightened grandparent, works on a landline, and fails visibly rather than silently.

This protocol gives each pair of people:

* A one-time in-person pairing whose result both people confirm by reading three words aloud.
* Everyday codes: three words per five-minute window, one sequence per direction, so neither
  person can produce the other's codes.
* Request-bound challenges: two words from the verifier, whose first bits name the kind of
  request (money, a secret, a pickup or other). The prover's device shows that kind before it
  reveals the three response words.
* A jointly confirmed ratchet that makes old device copies stop producing valid codes.
* A printed grid of single-use two-word cells for a person with no smartphone.

The protocol proves possession of a paired device. Procedures that accompany it (call back on a
known number; whoever made contact proves first; never pay on the same call) are outside this
document but are assumed in its security analysis ({{security}}).

## Requirements Language

{::boilerplate bcp14-tagged}

## Terminology

Pair:
: Two devices that completed pairing and hold the same pair secret.

A, B:
: The device that starts pairing (A) and the device that answers (B). The roles are fixed for
  the life of the pair and select the direction keys.

Prover, verifier:
: In a check, the person proving who they are and the person checking.

Window:
: A 300-second interval of Unix time.

Word:
: One entry of the 256-word list in {{wordlist}}; each word encodes one byte.

# Notation and Primitives

| Name | Definition |
|------|------------|
| `X25519(priv, pub)` | The function of {{RFC7748}}. An all-zero output MUST be treated as an error. |
| `SHA256(x)` | SHA-256 from {{FIPS180-4}}. |
| `HKDF(ikm, salt, info, L)` | HKDF-Extract and HKDF-Expand of {{RFC5869}} with SHA-256. An absent salt is 32 zero bytes. |
| `sub(K, info, L)` | `HKDF(K, absent, info, L)`. |
| `HMAC(k, x)` | HMAC-SHA-256 {{RFC2104}}. |
| `u64be(n)` | `n` as an 8-byte big-endian unsigned integer. |
| `a ‖ b` | Concatenation of byte strings. |
| `"label"` | The ASCII bytes of the label with no terminator. Every label begins with `p2pmfa-v0 ` (including the trailing space). |
| `words(x)` | The sequence of words whose indices are the bytes of `x`, in order. |

Implementations MUST compare words case-insensitively and SHOULD accept any run of spaces or
punctuation between typed words.

# Pairing {#pairing}

## Messages

Devices A and B each generate an X25519 key pair (`priv_a`, `pub_a`; `priv_b`, `pub_b`) and a
16-byte random nonce (`n_a`; `n_b`) from a cryptographically secure source. They exchange:

~~~
M1  A -> B : commit = SHA256("p2pmfa-v0 commit" ‖ pub_a ‖ n_a), name_a
M2  B -> A : pub_b, n_b, name_b
M3  A -> B : pub_a, n_a
~~~

B MUST recompute `commit` from M3 and MUST abort the pairing if it differs from M1. A MUST NOT
send M3 before it has received M2.

Both sides then compute:

~~~
Z        = X25519(own private key, other public key)
T        = SHA256("p2pmfa-v0 transcript" ‖ pub_a ‖ n_a ‖ pub_b ‖ n_b)
K0       = HKDF(Z, T, "p2pmfa-v0 pair secret", 32)
pair_id  = sub(K0, "p2pmfa-v0 pair id", 16)
confirm  = words(sub(K0, "p2pmfa-v0 confirm", 3))
~~~

Each device displays the three `confirm` words. The two people read them aloud to each other.
A device MUST NOT store the pair until its user has affirmed that the words match, and MUST
discard all pairing state if the user reports a mismatch.

Names are chosen by each person for display only. They MUST NOT enter any derivation. A
receiving device MAY let its user rename the pair.

## Encoding

Each message is the ASCII prefix `P2PMFA0.` followed by the base64url encoding without padding
({{RFC4648}}, Section 5) of a UTF-8 JSON object {{RFC8259}}. Byte fields are base64url without
padding. Receivers MUST ignore unknown members.

| Message | JSON object |
|---------|-------------|
| M1 | `{"t":"m1","c":<commit>,"name":<string of at most 40 characters>}` |
| M2 | `{"t":"m2","pub":<pub_b>,"n":<n_b>,"name":<string of at most 40 characters>}` |
| M3 | `{"t":"m3","pub":<pub_a>,"n":<n_a>}` |

In the intended use each message is shown as a QR code and scanned by the other device in the
same room.

## Trust Level

A device SHOULD record how the three messages travelled. If all three were scanned by camera,
the pair is `in-person`. If any message was transferred as pasted text, the pair is `remote`, and
the user interface MUST show the lower trust wherever the pair is shown. Remote pairing without a
PAKE is exposed to an active attacker in the middle who also controls the spoken comparison
channel ({{sec-remote}}).

# Everyday Codes {#codes}

For the current pair secret `K` (initially `K0`, see {{ratchet}}):

~~~
k_a2b      = sub(K, "p2pmfa-v0 dir a2b", 32)       used when A proves to B
k_b2a      = sub(K, "p2pmfa-v0 dir b2a", 32)       used when B proves to A
w          = floor(unix_seconds / 300)
code(k, w) = words(first 3 bytes of HMAC(k, "p2pmfa-v0 code" ‖ u64be(w)))
~~~

A device shows its own direction's code ("say to them") and the other direction's code ("they
should say"). A verifier MUST accept a spoken code that equals `code(k, w')` for the prover's
direction key and any `w'` in `{w - 1, w, w + 1}`, and MUST reject all others. A code is
therefore accepted for between 10 and 15 minutes and tolerates five minutes of clock difference.

Everyday codes are for routine checks. A request involving money, a secret or a meeting SHOULD
use a request-bound challenge ({{challenge}}).

# Request-Bound Challenge {#challenge}

The verifier chooses the kind of request:

| kind | value | Prover's device states |
|------|-------|------------------------|
| money | 0 | They are checking a request for MONEY |
| secret | 1 | They are checking a request for a CODE or PASSWORD |
| pickup | 2 | They are checking a request to COME AND GET YOU or meet |
| other | 3 | They are checking some other request |

~~~
r          = 14 bits from a cryptographically secure random source
c          = 2 bytes: (kind << 6) | (r >> 8), r & 0xff
challenge  = words(c)
response   = words(first 3 bytes of HMAC(k_prover, "p2pmfa-v0 response" ‖ c))
~~~

`k_prover` is the prover's own direction key: `k_a2b` if A proves, `k_b2a` if B proves.

The verifier speaks the two challenge words. The prover enters them. The prover's device MUST
display the kind of request, prominently, before and together with the response words, along
with advice not to read the response if the prover made no such request. The verifier's device
compares the spoken response with its own computation and MUST NOT reveal the expected response
to its user.

The challenge has no time input. Freshness comes from the verifier's randomness, so the check
works when the two clocks disagree.

# Secrets Over Time {#ratchet}

~~~
K_{e+1} = sub(K_e, "p2pmfa-v0 ratchet", 32)
~~~

All derivations in {{codes}} and {{challenge}} use the current epoch's `K_e`. `pair_id` is fixed
from `K0` for the life of the pair.

This version advances the epoch only by joint action: both users request a refresh, each device
displays `words(sub(K_{e+1}, "p2pmfa-v0 confirm", 3))`, and each user affirms that the words
match. A device MUST then delete `K_e`. After that, a backup or stolen copy holding `K_e` stops
producing accepted codes.

Devices SHOULD hold `K_e` as a non-extractable key where the platform provides one.

# Paper Code Grid {#grid}

For a person with no smartphone, the other person's device generates a 32-byte random grid
secret `G` and prints:

~~~
grid_id    = hex(first 4 bytes of HMAC(G, "p2pmfa-v0 grid id"))
cell(r, c) = words(first 2 bytes of HMAC(G, "p2pmfa-v0 grid" ‖ byte(r) ‖ byte(c)))
rows A..F are r = 0..5; columns 1..6 are c = 0..5
~~~

The device keeps `G` and the set of used cells. To check the paper holder, the device chooses an
unused cell, asks for it by row and column, compares the two words, and marks the cell used. To
prove itself, the device's user reads the cell that the paper holder names, and the paper holder
crosses it out. Each cell MUST be used at most once. A new sheet MUST use a new `G`.

# Word List {#wordlist}

The word list contains 256 distinct, short, common English words; the word at index `i`
encodes the byte `i`. It is published with the reference implementation as `wordlist.txt`, one
word per line, ASCII, newline-terminated, and its SHA-256 is
`6a46068a2f0b7210f883a01377d202cceeaa297a621f472dc21ded945f6447a2`. Implementations MUST use
this exact list; a different list is a different protocol.

The words are meant to be easy to say and hear, including for older listeners, and not alarming.
Localised lists would need their own protocol label.

# User Interface Requirements {#ui}

The protocol's security depends on what people do with the words. A conforming implementation:

* MUST describe a failed check as a reason to slow down and use another way to reach the person
  (for example, calling back on a known number), and MUST NOT describe it as proof of fraud.
* SHOULD present the rule that whoever initiated contact proves first. A person who received a
  call SHOULD NOT read out their own code first.
* MUST NOT offer any hidden or covert mode, such as a code that silently signals duress.

# Security Considerations {#security}

## Strength of the Words

Each word carries eight bits. Codes, responses and pairing confirmations carry 24 bits; challenges
carry 16 bits (14 random); grid cells carry 16 bits. None of these values is offered for offline
attack: each is checked once, live, by a person, and a failure is visible to that person. An
attacker who guesses a code has a probability of about 3 in 16.8 million per attempt, counting the
three accepted windows.

## Commitment

Because A commits to `pub_a` and `n_a` before seeing B's values, and B reveals its values before
seeing A's, an active attacker in the middle cannot search for key pairs whose confirmation words
collide. Each attempt succeeds with probability 2^-24, and a failed attempt shows different words
on the two screens. Reviewers are asked to confirm this argument, in particular that A's refusal
to send M3 before M2 is sufficient.

## Relay {#sec-relay}

An impersonator posing as B to A cannot answer A's challenge without B's device. If the
impersonator contacts B on a second line and relays A's challenge, B's device states the kind of
request A is checking, which B did not make. If B also follows the rule that whoever made contact
proves first, B demands the impersonator's code first, which requires A, who is waiting for B's
answer; the relay cannot complete without one person deviating from the procedure.

## Replay and Reflection

Responses depend on the verifier's fresh 14-bit randomness. An attacker who stockpiles responses
for one kind has a 2^-14 chance per challenge of holding a match, and otherwise must guess 24
bits. Direction keys differ, so a challenge reflected to its sender yields a different response.

## Compromised Devices

The protocol cannot protect a person whose unlocked device is in an attacker's hands.
Implementations SHOULD require device unlock before showing codes. Recovery is a new in-person
pairing. The ratchet ({{ratchet}}) limits the value of old copies but does not help against a
current one.

## Remote Pairing {#sec-remote}

When pairing messages travel as text over a channel the attacker controls, an attacker who can
also intercept the spoken confirmation can complete two separate pairings. This version therefore
labels such pairs as lower trust. A PAKE such as CPace {{I-D.irtf-cfrg-cpace}} would remove the
need for an in-person meeting but is not used until an audited implementation exists.

## Clocks

Everyday codes depend on both devices' clocks agreeing within about five minutes. Challenges and
the paper grid do not depend on clocks and remain usable when clocks are wrong.

# Privacy Considerations

After the application has loaded, the protocol sends nothing over any network. Pair secrets,
names and grid secrets stay on the two devices. The words spoken during a check reveal nothing
about the pair secret to an eavesdropper beyond the single code, which is valid for at most 15
minutes, or the single response, which is bound to one challenge. `pair_id` is never spoken or
sent.

# IANA Considerations

This document has no IANA actions.

--- back

# Test Vectors {#vectors}

These values come from the reference implementation and are reproduced by an independent
WebCrypto implementation. All byte strings are lowercase hexadecimal. Private keys are the
X25519 scalars before clamping.

<!-- vectors:begin -->
~~~
a_private        = 0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20
a_public         = 07a37cbc142093c8b755dc1b10e86cb426374ad16aa853ed0bdfc0b2b86d1c7c
a_nonce          = a0a1a2a3a4a5a6a7a8a9aaabacadaeaf
b_private        = 65666768696a6b6c6d6e6f707172737475767778797a7b7c7d7e7f8081828384
b_public         = 5714769d116bf76436ae74bc793d2c30ad1903c59ac5273805c7e2698b410c36
b_nonce          = b0b1b2b3b4b5b6b7b8b9babbbcbdbebf
commitment       = d6df3094a403596ade3fda37a3b2d87c7ce32ff74dbbd64daccc30d5fe8746fa
shared           = c9ea6a3f79a000b60b076d4afc990b272f3f0b5aaa3f0b8713c209273e363863
transcript       = 96a966b3b907fc90e0a170ad0cc95a49a864f8375c33cfe37c9430e2ccf1e115
pair_id          = 9a89013f36d353853fc48d5a634d92b3
K0               = 3cf85237ee585e24f991a0e058aec88abe74227c91bff0742a8559f1a5b934f1
confirm_0        = cactus donkey cloud
k_a2b_0          = b1d89662509fdaa1a28f141918ffc3c47af3ce80528d33c2901fc9642176be35
k_b2a_0          = bbcd16a5493eef0fefabad5936b012ee738289b76809f5029daa37452cc3efb2
code_a2b_0_w0    = honey camera house
code_b2a_0_w0    = meadow summer trolley
code_a2b_0_w5882112 = onion door comet
code_b2a_0_w5882112 = beaver wallet fork
challenge_152b   = boat cheese
response_a_152b  = candle sprout wallet
response_b_152b  = crown moose olive
challenge_6a56   = island frog
response_a_6a56  = apron fish berry
response_b_6a56  = magnet grape wolf
K1               = f6d7b6e8d1d647ac81aa92ac37a398b63d669f9c5bd65fdec639069e7bc8166e
confirm_1        = jam pizza pepper
K2               = b6f4651014542cc5cf373cf6ce544b6da4c98d6bd5dbb216647c7e25ee5efa25
confirm_2        = llama salad panda
grid_secret      = c8c9cacbcccdcecfd0d1d2d3d4d5d6d7d8d9dadbdcdddedfe0e1e2e3e4e5e6e7
grid_id          = 76eeefe1
grid_C4          = gravy planet
words_00017f80feff = acorn anchor maple marble yogurt zebra
~~~
<!-- vectors:end -->

Challenge `152b` has kind money (0); challenge `6a56` has kind secret (1). Window 5882112 is
Unix time 1764633600. The full set, including all 36 grid cells, is `spec/test-vectors.json` in
the reference repository.

# Changes From the Repository Specification

None in substance. This document restates {{P2PMFA-SPEC}} with requirement language; the
repository specification and its vectors remain authoritative.

# Acknowledgments
{:numbered="false"}

The design draws on public reporting about family-emergency and business-email-compromise
fraud and on the short-authentication-string literature.
