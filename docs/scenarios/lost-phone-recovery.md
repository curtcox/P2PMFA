# Scenario: lost-phone recovery

Attacker: recovery attacker · Channel: text or call from an unknown number, later in person
(variant) · Target: a paired relative · Covered today by: A1 (in-person pairing only; there is
no remote re-pair path), P1, P3

## Setup

- Target (Aunt Mei) is paired with her nephew Kai. Kai's real phone works fine.
- The attacker wants to become Mei's trusted "Kai" in the app, so later checks pass.

## Script

| Step | Scammer says or does | What exposes it | Largest loss at this point |
|------|---------------------|-----------------|----------------------------|
| 1 | Text from a new number: "Auntie, it's Kai. Lost my phone at the airport. Can we set up the family app again on this one?" | **P1**: call Kai's old number. | None |
| 2 | "Just send me a screenshot of the QR code, I'll scan it." | **A1**: pairing by screenshot or pasted text is labelled `remote`, lower trust, on every screen. The site says "pair again in person". | A lower-trust false pair |
| 3 | "Or tell me the three words on your screen." | **A1**: confirm words are read aloud **together, in the same room**; reading them to someone remote defeats the point. | A lower-trust false pair |
| 4 | Mei pairs remotely anyway. Later: "Auntie, it's Kai, I need $2,000." Mei checks the code; it verifies, because she is checking the false pair. | The app shows "remote pair" in the check screen. **P3**: money still means verify and wait; call Kai on his old number. | $2,000 |
| 5 | "Delete the old Kai, he's my lost phone." | Removing a pair is instant in Phase 1. Not yet: **S4** delayed weakening and notice to the old device. | Mei loses her real link to Kai |
| 6 | Variant: attacker asks a circle member to vouch remotely. | Not yet: Phase 2 `remote-vouched` needs a circle member's own device; m-of-n plus delay plus notice to the old device (A7). | — |

## Pass condition (staged)

Mei refuses to pair except in person, or calls Kai's old number, **by step 2**. Partial pass:
she pairs remotely but the "remote" label leads her to call back at step 4.

## Automated test

Yes:
- e2e: a pairing where any message arrives by paste (not camera) is stored and displayed with
  trust level `remote`, and the label appears on the check screen.
- There is no code path that restores a pair from a backup or from the other person's device
  (assert: no export of `K_e`, no restore-from-server).

## Gaps

- Phase 1 lets a user delete the real pair instantly. Delayed weakening is Phase 2 (S4).
- A genuinely lost phone is inconvenient: the person must meet to re-pair. That is the
  intended trade-off.
