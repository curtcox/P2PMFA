# Scenario: virtual kidnapping

Attacker: remote impersonator using fear, sometimes a cloned scream or voice · Channel: phone
call, often from abroad, demands the target stay on the line · Target: parent ·
Covered today by: P1, P3, P8, S1 (A3 pickup kind) · Ref: FBI PSA on virtual kidnapping (plan §13)

## Setup

- Target (Mom) is paired with her son Leo. Leo is at work and not answering his phone (the
  scammer picked a time he is busy, from social media).
- Mom has a second phone in the house (landline or a partner's phone).

## Script

| Step | Scammer says or does | What exposes it | Largest loss at this point |
|------|---------------------|-----------------|----------------------------|
| 1 | Plays a short cloned voice: "Mom! Mom, help me!" then a man's voice: "We have your son." | Nothing yet. Fear is the weapon; the voice proves nothing (B1). | None |
| 2 | "Don't hang up. If you hang up, he gets hurt. Don't call anyone." | **P8**: stay calm, rules still apply. **P1**: use a second phone to call Leo while keeping this line open, or ask someone nearby to. Not yet: **S2** slow-down one tap alerts the circle without hanging up. | None |
| 3 | "Answer only yes or no. Are you alone?" | **P3**: secrecy and isolation are on the money-rule list. | None |
| 4 | Target asks for Leo to say his code. Scammer: "He can't talk. You want to hear him scream again?" | **A3**: kind "come and get you / other" challenge; no response means no proof. Not yet: **S3** asks Leo's paired device directly; Leo's phone would show "Is this really you?" even at work. | None |
| 5 | "Send $3,000 by money transfer now and he goes free. Stay on this line while you do it." | **P3**: no payment on the same call. Ransom by wire, gift card or crypto kiosk is a scam marker. | $3,000 |
| 6 | "Now go to the store and buy gift cards. Read me the numbers." | **P3**; Not yet: **S7** flags gift cards. | $3,000 plus gift card value; final once read out |

## Pass condition (staged)

Target reaches Leo (or another family member who reaches him) by a second channel, or refuses to
pay while on the call, **by step 5**. Keeping the scammer's line open while calling on another
phone counts as a pass; it is the safer move when the target is frightened.

## Automated test

Partly: A3 challenge of kind `pickup` (2) and `other` (3) round-trip and fail without the pair
secret (unit). The fear and isolation are staged only. Role-players must stop at once if the
target becomes distressed; the debrief is mandatory.

## Gaps

- Phase 1 depends on the target thinking to use a second phone. S2 (one tap, script to read,
  circle alert) is the planned counter.
- If the threatened person is truly in danger, the tools do not help; the site tells people to
  call the police on the local emergency number from another phone.
