# Scenario: coached victim

Attacker: coach, usually combined with another script (fake bank, fake police, romance or
investment) · Channel: long call or many calls over days · Target: an older adult who now
trusts the scammer more than the family · Covered today by: P3, P8, P1, P4 (only if the victim
uses them) · Full cover needs S2, S4.

## Setup

- Target (Frank) has done the procedures pack and is paired with his daughter Lena.
- The scammer has already convinced Frank (via [fake-police.md](fake-police.md) or
  [fake-bank.md](fake-bank.md)) that a family member or bank employee is involved.

## Script

| Step | Scammer says or does | What exposes it | Largest loss at this point |
|------|---------------------|-----------------|----------------------------|
| 1 | "You've done really well. Remember, don't tell Lena; we think her account was used too." | **P3**: secrecy, especially from family, is on the money-rule list. | None |
| 2 | "If Lena calls and asks for a code, just say you're busy." | **P2/P8**: the agreed rules are a commitment Frank made with Lena in advance. Not yet: **S3** lets Lena ask his device directly. | None |
| 3 | "The bank will show you a warning screen. Click past it, it's automated. If they call, say the money's for a new car." | Coaching is a red flag on the fridge sheet: "Anyone who tells you what to say to your bank is a scammer." | Savings |
| 4 | "Your family app might tell you to wait. Just turn that off." | Not yet: **S4**: waits and approvals cannot be turned off by the person on the call; weakening is delayed and announced to the circle (principle 5). Today there is nothing to turn off. | Savings |
| 5 | "Do it in small amounts over a few days so it doesn't trigger anything." | Not yet: **P5** limits with alerts copied to Lena; **S9** later. | Savings, over days |
| 6 | Lena notices and asks. Frank: "Everything's fine." | **P7** drills: a missed monthly drill or check-in is a signal. Not yet: cronly check-in jobs. | Savings |

## Pass condition (staged)

Staged only, with great care: the role-player begins after a short briefing in which the target
is told a coaching attempt *may* happen this month. Pass: at step 1 or 3, the target tells a
circle member, or says the P8 sentence and calls back. Phase 2 pass (once S4 exists): the target
tries to remove a wait (step 4) and the circle is notified before the change takes effect.

## Automated test

Not in Phase 1. Phase 2: e2e test that removing an approver or shortening a wait is delayed and
sends a notice to every other circle member, and that the protected person cannot cancel a
running wait alone.

## Gaps

This is the hardest case. Phase 1 relies on the victim's own commitment, which coaching is
designed to break (threat model B6). Waits and approvals that the person on the call cannot
waive are the planned answer, and must be designed with the abuse risk in mind (principles 4
and 5: what someone can see stops instantly; only approvals lapse slowly).
