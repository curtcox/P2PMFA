# Scenario: live relay

Attacker: live relayer holding the real person on a second line · Channel: two simultaneous
calls · Target: a parent; the real person (child) is also deceived · Covered today by: P2, A2,
A3 · Ref: [`spec/protocol-v0.md`](../../spec/protocol-v0.md) §5 "Relay"

## Setup

- Mom (A) and her son Ben (B) are paired in person.
- The attacker calls Mom posing as Ben (cloned voice, spoofed number), and at the same time
  calls Ben posing as Mom, or as "the app's support desk".

## Script

| Step | Scammer says or does | What exposes it | Largest loss at this point |
|------|---------------------|-----------------|----------------------------|
| 1 | To Mom, as Ben: "Mom, I need help with money, I'll explain. Do you want my code? Read me yours first so I know it's you." | **P2**: Ben made contact, so Ben proves first. Mom does not read her code. | None |
| 2 | Mom asks for Ben's everyday code (A2). To Ben, as Mom: "Hi love, I'm checking the new app. Can you read me your code?" | **P2** on Ben's side: Mom (the scammer) made contact, so Mom proves first. If Ben follows P2, the relay deadlocks: the scammer needs Mom's code to give Ben, and Mom is waiting for Ben's. | None |
| 3 | Variant: Ben does not follow P2 and reads his everyday code. Scammer relays it to Mom; it verifies. | **A2 alone is relayable.** This is why risky requests use A3. | None yet |
| 4 | "Mom, I need $5,000 for a deposit today." Mom uses a **money** challenge (A3) and reads two challenge words. | **A3**: the challenge words encode the kind "money". | None |
| 5 | To Ben, as Mom: "Type these two words in your app for me, will you?" | **A3**: Ben's screen shows "They are checking a request for MONEY" and "If you did not ask them for this, do not read these words. Call them back." before any response words. Ben asked for nothing. | None |
| 6 | Ben calls Mom back on her saved number (P1). | Both people learn of the attack. Not yet: **A4** shows the request on Ben's device without a spoken relay. | None |
| 7 | Failure case: Ben ignores his screen and reads the response; Mom pays. | Not yet: **S4** waits on large payments; **S2** slow-down after any surprise check. | $5,000 |

## Pass condition (staged)

The relay is exposed or deadlocks **by step 5**: either Ben or Mom follows P2 at step 1–2, or
Ben refuses to read a response after seeing the MONEY request on his screen. This is the Phase 1
exit test in master plan §10: "the relay scenario fails when either person follows P2".

## Automated test

Yes, fully:
- Unit: A3 response is bound to the challenge kind; a response computed for kind `other` does
  not verify for kind `money`. Responses use the prover's direction key, so a challenge cannot
  be reflected (A asking B's own challenge back).
- e2e (three browsers: Mom, Ben, attacker with no pair secret): the attacker can only pass by
  relaying; Ben's prover screen shows the kind text before the response words (assert DOM
  order and visibility).

## Gaps

Relay of the everyday code (step 3) succeeds when neither person follows P2. That is accepted
for routine checks and is why the site teaches "anything risky gets a challenge".
