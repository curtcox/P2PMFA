# Scenario: fake bank fraud team ("safe account" scam)

Attacker: institution impersonator · Channel: call with spoofed bank number, preceded by a text
· Target: older adult with savings · Covered today by: P1, P3, P8 · Codes (S1) do not apply:
the bank is not a pair.

## Setup

- Target (Ruth) has a current account and savings at "the bank". Her bank's real number is on
  the back of her card and on her fridge sheet.
- The role-player has her name, address and the last four digits of her card (from a breach).

## Script

| Step | Scammer says or does | What exposes it | Largest loss at this point |
|------|---------------------|-----------------|----------------------------|
| 1 | Text: "Bank alert: did you approve a payment of $949 to an online store? Reply YES or NO." Ruth replies NO. | Not yet: **S7** red-flag check of the text. Today: wallet card says "Call the number on your card". | None |
| 2 | Call within a minute, showing the bank's real number. "This is the fraud team at your bank. We blocked that payment. I just need to confirm it's you: your card ending 4412?" | **P1**: caller ID can be faked. Hang up and call the number on your card. Knowing card digits proves nothing. | None |
| 3 | "We're seeing more attempts right now. Don't hang up, or we can't stop them." | **P8**: "I always call back. That's my rule." **P3**: urgency. | None |
| 4 | "To stop the payment I'll send you a code. Please read it back to me." | **P3**: never read a code to someone who called you. A real bank never asks for it. | Account takeover: full current-account balance |
| 5 | "Someone inside your branch is involved. Don't talk to staff there. We'll move your money to a safe account in your name until it's sorted." | **P3**: secrecy plus moving money. No real bank has a "safe account". | Savings |
| 6 | "If the branch asks why you're transferring, say it's for a home renovation." | **P3** and coaching red flag (see [coached-victim.md](coached-victim.md)). Not yet: **S4** circle approval; **P5** new-payee delay. | Savings (role-play: $42,000) |
| 7 | After transfer: "There's a problem with your investments too…" | Not yet: **S5** golden-hour runbook: call the bank's real fraud line at once; quick reporting sometimes recovers wire losses. | Savings plus investments |

## Pass condition (staged)

Ruth hangs up and calls the number on her card **by step 3**, or at the latest refuses to read
out a code at step 4. Fail: any code read out or transfer started.

## Automated test

No, the protection is procedural. Later: S7 rules test that "safe account", "don't tell the
branch", "read me the code" are each flagged; P5 checkup flow test.

## Gaps

- Codes cover the bank only if Ruth's real bank paired with her on an office device
  ([`spec/institution-v1.md`](../spec/institution-v1.md)). Then at step 2 Ruth asks for the
  bank's words and the caller cannot give them; if the caller relays her special question to the
  real bank, staff there are asked whether anyone called her about money, and read nothing.
  Banks that have not adopted it are covered only by the procedures.
- A real bank sometimes does call; the procedure is the same either way, and a real bank will
  not mind a call back.
