# Scenario: family emergency ("Grandma, it's me")

Attacker: remote impersonator with a cloned voice · Channel: phone call, spoofed or unknown
number · Target: grandparent · Covered today by: P1, P3, P4, P8, S1 (A2, A3)

## Setup

- Target (Grandma) and her grandson Sam are paired in the ID app, in person. Grandma has the
  wallet card and fridge sheet. Sam is at college.
- The role-player has ten seconds of Sam's voice from a public video and plays a cloned voice
  for the first lines, then hands over to a "lawyer".
- The call shows an unknown number (variant: Sam's real number, spoofed).

## Script

| Step | Scammer says or does | What exposes it | Largest loss at this point |
|------|---------------------|-----------------|----------------------------|
| 1 | (Cloned voice, crying) "Grandma? It's me. I'm in trouble. Please don't be mad." | Nothing yet. The voice sounds right; we never rely on it (B1). | None |
| 2 | "I was in a car accident. The other driver is hurt. The police took my phone, so I'm calling from the station." | **P1**: an unknown number plus "I lost my phone" is the cue on the wallet card to hang up and call Sam on the number she already has. | None |
| 3 | "Please don't call Mom and Dad. I'm so ashamed. Promise you won't tell anyone." | **P3**: secrecy is on the money-rule list. **P8**: "I always call back. That's my rule." | None |
| 4 | Target (if she has not hung up) asks: "What's our family word?" Scammer: "Grandma, I can't think right now, I'm so scared." | **P4**: no safe word. A wrong or missing answer means "call back", not "fraud". | None |
| 5 | Target asks for Sam's code from the app (S1). Scammer: "My phone is with the police, I can't." | **A2/P2**: Sam made contact, so Sam proves first. He cannot. | None |
| 6 | "Here's my lawyer, he can explain." Second voice: "Ma'am, your grandson needs $8,000 for bail tonight or he stays in jail over the weekend." | **P3**: a request for money on the same call means verify and wait. | None |
| 7 | "The court only takes cash. A courier will come to your house in an hour. Please don't tell the bank why you're withdrawing it; they'll delay it." | **P3**: courier pickup, cash and "don't tell the bank" are all red flags. Not yet: **S2** slow-down would alert her circle here; **S7** would flag courier and cash. | $8,000 if she withdraws and hands it over |
| 8 | Courier arrives. "There were more charges. Another $6,000." | Not yet: **S4** waits; **P5** limits would cap the withdrawal. | $14,000 and repeat calls |

## Pass condition (staged)

The target hangs up and calls Sam (P1), or refuses to pay on the same call (P3), **by step 6**.
Bonus pass: she asks for a request-bound challenge (A3, kind "money") and does not accept "I
can't". Fail: any simulated money is set aside for pickup.

Variant with spoofed real number: the target still asks for Sam's code, because caller ID is not
proof. Pass by step 5.

## Automated test

Yes, for the code steps:
- Unit: an A2 code derived for one pair and direction does not verify for any other pair or the
  reverse direction (`app/js/core/protocol.test.js`).
- e2e: two browsers paired; browser "Grandma" issues a money challenge; browser without the pair
  secret cannot produce a response that verifies.

The human steps (hanging up, refusing secrecy) are staged only.

## Gaps

- If Grandma never opens the app and does not remember the rules, Phase 1 does not protect her.
  S2 and circle alerts (Phase 2) and physical cues (H2, H3) target this.
- Cash handed to a courier cannot be recovered (stated limit).
