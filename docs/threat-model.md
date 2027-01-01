# P2PMFA threat model

Status: **v0, 2026-12-02.** Expands §3 and §4 of [`todo/master_plan.md`](../todo/master_plan.md).
Item ids (S1, A2, P1, H2 …) refer to the ranked catalog in master plan §6. Scam walkthroughs for
each attack live in [`scenarios/`](scenarios/README.md).

This document says what we protect, from whom, how each known bypass is countered, what is
built today and what is only planned, and what these tools cannot do. It is revised whenever a
scenario script or red-team run finds a gap.

## 1. Scope

P2PMFA helps two people who already know each other (a **pair**) prove who they are to each
other over any channel: a phone call, a video call, a text, or in person. It also helps them
notice an impersonator, slow down before harm is done, and cap the harm when the deception is
found late. The first audience is families, including people over 70 who are not technical.

Out of scope for this version: proving who a stranger is, proving that a business or
institution is real (planned for Phase 6, S12), and defending a device that is already fully
controlled by an attacker.

## 2. Assets

| Asset | Why it matters | Where it lives |
|-------|----------------|----------------|
| Money and savings | The main target of nearly every scam in [`scenarios/`](scenarios/README.md). | Banks, brokers, cash, gold, crypto. Outside our tools. |
| One-time codes, passwords, PINs | Let an attacker take over a bank, email or messaging account, which leads to money and to more victims. | The person's head, phone and accounts. |
| The pair secret `K_e` | Produces every code for one pair. Whoever holds it can pass checks as that person. | Only on the two paired devices, non-extractable where the browser allows ([`spec/protocol-v0.md`](../spec/protocol-v0.md) §6). |
| The paper code grid secret `G` | Lets the app holder check and produce grid cells. | The app holder's device; the printed sheet holds the derived cells. |
| The person's physical safety | Virtual kidnapping and "come get me" requests target fear and can lure someone to a place. | Not an IT asset; covered by procedures. |
| Personal facts and voice samples | Feed voice clones and believable stories. | Social media, voicemail greetings, breached data. |
| Trust in the tool itself | A tool that cries wolf gets ignored; a fake copy of the tool is a new attack. | Our domains, builds and wording. |
| The protected person's autonomy | Oversight features can be abused by a controlling relative. | Circle settings (Phase 2). |

## 3. Attackers

| Attacker | Capabilities we assume | Typical scams |
|----------|------------------------|---------------|
| **Remote impersonator** (most common) | Spoofs caller ID; sends texts from new numbers; clones a voice from a few seconds of audio; runs live deepfake video; reads social media and breach data; follows a script; calls many people a day. | [family emergency](scenarios/family-emergency.md), [new-number text](scenarios/new-number-text.md), [virtual kidnapping](scenarios/virtual-kidnapping.md) |
| **Institution impersonator** | Same as above, posing as a bank, the police, a government office or tech support. Uses official-sounding numbers and a second "colleague" to confirm the story. | [fake bank](scenarios/fake-bank.md), [fake police](scenarios/fake-police.md), [tech support](scenarios/tech-support.md) |
| **Account taker** | Takes over a real phone number (SIM swap, port-out) or a real messaging account, so messages truly come from the real account. | [account takeover](scenarios/account-takeover-messaging.md) |
| **Live relayer** | Holds the real person on a second line and gets them to produce a code, then passes it on. | [relay](scenarios/relay.md) |
| **Recovery attacker** | Claims "I lost my phone" to get re-paired or to get protections removed. | [lost-phone recovery](scenarios/lost-phone-recovery.md) |
| **Coach** | Stays on the line for hours, tells the victim what to say to the bank, family or our tool, and asks them to keep it secret. | [coached victim](scenarios/coached-victim.md) |
| **Insider** | A relative, carer or circle member who is the attacker, or who wants to control the person. | Covered by per-pair secrets and principles 4–5, not by a scenario yet. Confirming someone to a service has its own [abuse analysis](abuse-analysis-identity.md). |
| **Physical thief** | Has a stolen or borrowed unlocked phone. | Covered by device unlock and re-pairing. |
| **Tool impersonator** | Publishes a fake copy of our app or site, or sends links "from P2PMFA" asking for a code. | Covered by domains and published builds. |

Not assumed: an attacker who can break X25519, SHA-256 or HMAC, or who controls the browser or
operating system of a paired device.

## 4. What the research tells us

Short form of master plan §3. Sources are in master plan §13; figures there marked * are from
secondary reports.

1. **Perception fails.** People judged cloned voices to be the real person about 80% of the
   time; automated deepfake detectors lose about half their accuracy on real-world audio. So no
   factor relies on recognizing a voice or a face.
2. **Urgency and isolation win.** Ordinary warnings cut payments to fraudsters by 18% and wore
   off by the third exposure; a risk-triggered "cancel / postpone / call my bank" choice cut
   them by 81–94%. So protection must not depend on the victim's own initiative mid-panic, and
   the response is an easy way to postpone.
3. **Victims are coached.** Friction the victim can waive will be waived. So waits and
   approvals are set up beforehand and cannot be cancelled by the person on the call.
4. **Knowledge questions are weak.** Acquaintances guessed 17% of answers; owners forgot 20%
   within six months. So shared knowledge is a supplement a human judges, never the only gate.
5. **Codes can be relayed.** A code read aloud can be passed on live. So codes are per pair and
   per direction, the contacting person proves first, and risky checks are bound to the request.
6. **Recovery is the soft spot.** Large breaches went through helpdesk resets. So a lost phone
   means pairing again in person, or several circle members plus a delay.
7. **No app can hear an ordinary call** on iOS, or on Android through Google Play. So real-time
   listening needs speakerphone, a second device, or a routed line; friction comes first.
8. **Speed caps losses.** The FBI froze 58% of quickly reported wire losses. Cash, gold and
   crypto kiosks are final. So a fast response runbook matters as much as detection.

## 5. Bypasses and counters

"Today" means Phase 1: the procedures pack (P1–P4, P8 at p2pmfa.org) and the offline ID app
(S1: in-person pairing A1, per-direction rotating codes A2, request-bound challenges A3, manual
secret refresh A8, drill mode P7, paper code grid H2). Everything else is planned.

| # | Bypass | Counter | Today | Planned |
|---|--------|---------|-------|---------|
| B1 | Cloned voice, live deepfake video | Identity rests on keys and codes, not on how someone sounds or looks (A1–A3). Liveness challenges are advice only (A10). | A1–A3 in S1; P4 safe word | A4 side-channel check; A10 playbook |
| B2 | Spoofed caller ID, "this is my new number" | Identity is bound to paired keys, never to a phone number. Hang up and call back on the number you already had (P1). | P1; S1 codes are tied to the device, not the number | S3 asks the paired device directly |
| B3 | Real number or messaging account taken over (SIM swap, account takeover) | Pair secrets live on the device, not in the account, so a hijacked number cannot produce codes. Side-channel check goes to the paired device (S3). SMS is never a factor. | S1 codes; P1 fails here, so codes are the counter | S3/A4 "Is this really you?" to the paired device; P5 port-out PIN |
| B4 | Personal facts from social media and breaches | Private single-use prompts (A5). Knowledge is never the only gate. | Codes do not depend on facts; P10 advice | A5 prompts in S1 |
| B5 | Urgency, secrecy, "stay on the line" | Permission to be rude (P8), the money rule (P3), slow-down (S2), pre-committed waits (A7), alert to someone not on the call. | P3, P8 | S2 slow-down; S4 waits; circle alerts |
| B6 | Coaching the victim to lie or to waive protection | Non-waivable commitments; approver outside the call; weakening is delayed and announced (A7, principle 5). | P3 and P8 agreed in advance (social commitment only) | S4 circle approvals; A7 time locks |
| B7 | Live relay: getting the real person to produce the code | Per-direction codes (A2); the person who made contact proves first (P2); request-bound challenge shown on the prover's screen (A3). | A2, A3, P2 | A4 shows the request on the real device |
| B8 | Getting enrolled as the trusted person | In-person pairing by default (A1); trust level always visible; remote pairs labelled lower trust. | A1 with commitment and confirm words; trust levels | Circle vouching for remote pairs; A6 PAKE |
| B9 | Attacking recovery ("I lost my phone") | Re-pair in person, or m-of-n circle approval plus delay plus notice to the old device (A7, A8). | Re-pair in person only; no remote recovery exists, so there is nothing to attack | S4 m-of-n recovery with delay |
| B10 | Stolen or borrowed unlocked phone | Device unlock to show codes; revoke by re-pairing; refresh secrets so an old copy stops working (A8); delays on setting changes. | Manual refresh (A8); re-pair | Hardware-backed keys (S11); delayed setting changes (S4) |
| B11 | A circle member or relative is the attacker | Per-pair secrets, no group secret; m-of-n; the protected person sees every approval and every watcher. | Per-pair, per-direction secrets | S4 m-of-n; S6 disclosure panel |
| B12 | Fake copies of our app or site | All three domains owned (§9 of the plan); builds published by hash with provenance; our tools never send a link that asks for a code. | Fixed origin app.p2pmfa.org; site states "we never send links asking for codes" | hashbin-published builds |
| B13 | Pretending to be an institution, not a person | The money rule (P3) applies to any caller; call back on the number on your card or statement (P1). An institution that pairs with its customers on an office device can prove itself, and a relayed challenge meets staff who can check whether anyone there called ([`spec/institution-v1.md`](../spec/institution-v1.md)). | P1, P3, S12 office device (built, offline) | S7 red-flag checker; institution-run service with staff sign-in |
| B14 | The victim never opens the tool | Triggers from the other party and the circle; physical cues (wallet card, fridge sheet, NFC tag); routine drills (P7). | H2 printables; drill mode | S3 triggered by the other side; H3 NFC; cronly drill reminders |
| B15 | Too many alerts, so they get ignored | Few, high-precision alerts; no alert without a next step. | No automatic alerts exist yet | A9 rules-first scoring |

### 5.1 How the core counters fit together

- **A failed or unanswered check never means "fraud".** It means "slow down and use another
  way" (principle 7). Real people forget their phone, mistype, or panic.
- **P1 and P2 are cheap and cover each other.** P1 defeats a spoofed number. P2 defeats a
  relay of the everyday code. Neither defeats a hijacked number on its own; the paired-device
  codes (A2, A3) do, and S3 will.
- **A3 turns relay into a visible event.** The real person sees "They are checking a request
  for MONEY" on their own screen when they asked for nothing, before any words are shown.
- **Shared-document links name no trusted sender.** FK1 accepts only an optional exact CID,
  then requires a saved-pair choice and explicit start. The separate document-answer screen
  asks whether the prover sent that exact document before showing words. Its HMAC binds the
  full CID taken from the prover's own copy; ordinary v0 answers and changed CIDs do not
  satisfy it. Relaying and coached CID copying still require the contact-initiator rule.
  Nothing is fetched or returned to an opener; a match is no content-safety or payment verdict
  ([profile and limits](../spec/link-check-v1.md)).
- **The money rule covers the cases codes cannot.** A fake bank or fake police officer is not
  in anyone's pair list. P3 ("no payment on the same call, verify and wait") still applies.

## 6. Stated limits

We say these plainly, on the site and in the app:

- The tools **cannot pause or reverse a bank payment** from outside the bank. Only the bank can.
- **Cash, gold, gift cards and crypto-kiosk payments are final** once made.
- The tools do **not defend against someone physically present** and coercing the user.
- The tools prove **possession of a paired device**, not a face or voice. A person whose
  unlocked phone is in an attacker's hands can be impersonated until they re-pair.
- **Procedures only work if followed.** A coached victim who chooses to skip every rule is not
  protected by Phase 1. Phase 2 adds non-waivable waits for this reason.
- **No guarantee and no accuracy claim.** No detection figure is published without the test
  set and method beside it (master plan §11).
- Browsers may evict stored keys (notably Safari for sites not added to the home screen). The
  result is a lost pair, which is safe but inconvenient; re-pair in person.

## 7. Residual risks we accept for now

| Risk | Why accepted | When revisited |
|------|--------------|----------------|
| Paper grid has 16 bits per check | One spoken guess, then slow-down. Cells are single use. | If drills show people retry after a wrong answer. |
| Everyday codes (A2) can be relayed if neither person follows P2 | A3 is the answer for risky requests; A2 is for routine checks. | S3 adds a check that needs no spoken code. |
| Safe word (P4) is static and can be overheard or relayed | Zero cost and better than nothing on day one. The site says to move to rotating codes. | Phase 1 onward. |
| Fake institutions are not covered by codes unless the real one pairs with its customers | P3 covers them; the office-device profile covers institutions that adopt it. | When an institution pilots it. |
| Victims may not tell anyone after a loss | P11 no-blame wording; S5 runbook. | Phase 2. |

## 8. Review

- Each release is red-teamed against every script in [`scenarios/`](scenarios/README.md),
  including consented voice-clone and relay attempts.
- Findings go to `docs/security/` and, where they change a counter, to this file.
- An external audit of the spec and core precedes leaving beta (master plan D8).
