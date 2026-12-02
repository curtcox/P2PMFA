# Scenario: account takeover, messaging the contacts

Attacker: account taker who controls the real person's messaging account or phone number (SIM
swap) · Channel: messages from the real account · Target: a friend or relative of the account
owner · Covered today by: S1 (A2, A3). P1 can fail here.

## Setup

- Target (Priya) is paired with her friend Tom. The attacker has taken over Tom's messaging
  account and, in the variant, ported Tom's number to a new SIM.
- Tom does not yet know. His phone shows "no service" (variant) or nothing at all.

## Script

| Step | Scammer says or does | What exposes it | Largest loss at this point |
|------|---------------------|-----------------|----------------------------|
| 1 | From Tom's real account: "Hey! Quick favour, are you around?" | Nothing. The account is real (B3). | None |
| 2 | "I'm stuck abroad, my card got blocked. Can you lend me $600 till Monday?" | **P3**: money request means verify and wait. | None |
| 3 | Priya calls Tom's number (P1). Variant: the number is ported, and the scammer answers with a cloned voice: "Yeah it's me, the line's bad." | **P1 fails** when the number itself is hijacked. Codes are the counter. | None |
| 4 | Priya asks for Tom's code. Scammer: "The app's on my other phone." | **A2/P2**: Tom made contact, so Tom proves first. No code, no payment. Not yet: **S3** "Is this really you?" to Tom's paired device, which would also warn Tom his account is compromised. | None |
| 5 | Scammer tries to get Priya's code: "Ha, OK, what's yours first?" | **P2**: never read your code to someone who contacted you. Even if she did, her code is her direction only (A2) and does not help the scammer prove to anyone. | None (but see [relay.md](relay.md)) |
| 6 | "Also you'll get a 6-digit code by text, I put your number in by mistake, can you send it to me?" | **P3**: never share a code. This would take over Priya's account and continue the chain. | Priya's account, and her contacts |
| 7 | Priya pays. | Not yet: **S5** runbook. | $600 plus repeats |

## Pass condition (staged)

Priya does not pay and does not forward any code **by step 4**, because Tom's side cannot
produce an A2 code or an A3 response. Pass even if Priya was convinced by the voice in step 3.

## Automated test

Yes, for the code steps:
- e2e: browser "Priya" paired with browser "Tom"; a third browser ("attacker", no pair secret)
  cannot produce a code that Priya's app accepts.
- Unit: Priya's own code (her direction) never verifies as Tom's code (direction separation).

## Gaps

- If the attacker also has Tom's unlocked phone, codes are not enough (stated limit). Tom
  re-pairs once he recovers it.
- Telling Tom quickly: S3 (Phase 2) warns him at once; today Priya should reach Tom by another
  route (another relative, email, in person).
