# Spike: CPace for remote pairing (A6)

Question: can remote pairing use a PAKE so two people at a distance can pair from a short
spoken secret without an attacker in the middle?

Findings (2026-12-02, from the master plan research; not re-verified here):

- CPace is an IRTF CFRG draft (draft-irtf-cfrg-cpace), not yet an RFC.
- No audited, maintained JavaScript library was found. Building it from a curve library
  (ristretto255 or X25519 with an Elligator map) would be custom cryptography assembly, which
  Principle 10 rules out until reviewed.
- In-person pairing (spec §3) needs no PAKE.

Decision: A6 stays out of the core. Remote pairing in v0 is the text fallback, labelled lower
trust. Revisit when an audited implementation exists, or as part of the external review (D8).
