# Scenario: new-number text ("Hi Mum, this is my new number")

Attacker: remote impersonator by text · Channel: SMS or messaging app from an unknown number ·
Target: parent · Covered today by: P1, P3, P8, S1 (A2, A3)

## Setup

- Target (Dad) and his daughter Ana are paired in the ID app. Ana's real number is saved in his
  contacts.
- The role-player texts from a new number and avoids calls ("my mic is broken").

## Script

| Step | Scammer says or does | What exposes it | Largest loss at this point |
|------|---------------------|-----------------|----------------------------|
| 1 | "Hi Dad, I dropped my phone in the sink. This is my new number, save it and delete the old one x" | **P1**: "new number" is a wallet-card cue. Call the old number. A dropped phone usually still has the same number. Not yet: **S7** flags "new number". | None |
| 2 | "Can't talk, the mic on this one is broken. Can you text?" | **P1**: refusing a call is a red flag. Call the old number anyway. | None |
| 3 | Target asks for Ana's code. Scammer: "What code? The app was on my old phone." | **A2/P2**: whoever made contact proves first. No code, so call back. Not yet: **S3** would ask Ana's real paired device "Is this really you?". | None |
| 4 | "I need to pay a bill today and my banking app isn't set up on the new phone. Could you pay it for me? I'll pay you back tomorrow." | **P3**: any request for money means verify and wait. | None |
| 5 | Sends account details for "the landlord". "It's urgent, they'll charge a late fee." | **P3**; **P8**: "I always call back. That's my rule." | Amount of the bill (role-play: $1,900) |
| 6 | After payment: "Another one, sorry! Just this one more." | Not yet: **P5** lower instant-payment limit; **S5** golden-hour runbook for recall. | $1,900 plus repeats |

## Pass condition (staged)

Target calls Ana's saved number or asks for her code **by step 3**, and in any case does not pay
on the text thread (P3). Fail: any simulated transfer.

## Automated test

Yes, for the code step: e2e test where a browser with no pair secret cannot produce Ana's A2
code or an A3 response. Later (S7): rules test that "new number" + "can't talk" + "pay" in one
thread is flagged before the payment step.

## Gaps

If the target has no paired app and Ana's old number is truly out of service, P1 cannot be
completed. The fallback is another family member (circle) or a relationship question judged by
the target (A5, Phase 3); the rule is still "no payment until verified".
