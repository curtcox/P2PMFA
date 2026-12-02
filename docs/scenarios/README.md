# Scam scenario scripts

One script per scam type in the research taxonomy (master plan §11). Each script gives the
setup, the scammer's lines step by step, which procedure or tool exposes the scam at each step,
the largest loss possible at that point, and the pass condition for a staged test. Threats and
counters are summarised in [`../threat-model.md`](../threat-model.md); item ids (P1, S1, A3 …)
refer to master plan §6.

Lines are realistic but generic. No real organization is named or imitated; "the bank" stands
for whichever bank the role-player picks.

## Index

| Script | Attacker pretends to be | First exposed today by | Needs planned item for full cover | Automated test |
|--------|-------------------------|------------------------|-----------------------------------|----------------|
| [family-emergency.md](family-emergency.md) | A grandchild in trouble | P1 call back; P3 money rule; A3 challenge | S2 slow-down, S4 waits | Yes, code steps (two-browser e2e) |
| [new-number-text.md](new-number-text.md) | A child texting from "a new number" | P1 call back; A2 code | S3 side-channel, S7 red flags | Yes, code steps |
| [virtual-kidnapping.md](virtual-kidnapping.md) | A kidnapper holding a relative | P1 call the relative; A3 "come get you" check | S2, S3, circle alerts | Partly (A3 pickup kind) |
| [fake-bank.md](fake-bank.md) | The bank's fraud team | P1 call the number on your card; P3 | S7, P5 limits, S12 | No (procedure only); S7 rules later |
| [fake-police.md](fake-police.md) | A police officer or court | P1; P3 | S2, S7 | No (procedure only) |
| [tech-support.md](tech-support.md) | A computer company's support desk | P3; P1 | S7, S2 | No (procedure only) |
| [account-takeover-messaging.md](account-takeover-messaging.md) | A friend, from their real hijacked account | A2/A3 codes (P1 can fail) | S3 side-channel | Yes, code steps |
| [relay.md](relay.md) | The real person, via a live relay | P2 caller proves first; A3 request shown | A4 | Yes, fully (protocol + e2e) |
| [lost-phone-recovery.md](lost-phone-recovery.md) | A relative who "lost their phone" | Re-pair in person only (A1) | S4 m-of-n recovery | Yes (no remote re-pair path exists) |
| [coached-victim.md](coached-victim.md) | Anyone, coaching the victim to skip the rules | P8, P3 (only if followed) | S2, S4 non-waivable waits | No (staged only); S4 tests later |

## How to run a staged test

1. Two volunteers: a **role-player** (scammer) and a **target**, plus an observer with a timer.
   Where a script involves the real person (relay, account takeover), a third volunteer plays
   them. Everyone consents in writing; voice clones are used only of a consenting volunteer.
2. The target has had the procedures pack and, if the script uses it, a paired ID app, but is
   not told which script is coming.
3. The role-player follows the script, improvising only to keep the conversation going.
4. The observer records the step at which the scam was exposed or stopped, and the "largest
   possible loss" at that step. Payments are simulated with play money or a printed form.
5. Debrief without blame (P11). Record the result in `docs/security/` and update the script.

**Pass** means the target stops before any simulated loss, by the step named in the script.
A pass never depends on the target recognizing a voice.

## How automated tests map

Automated tests can cover the parts that are code: pairing, everyday codes, request-bound
challenges, the paper grid, and the absence of a remote re-pair path. They live in
`app/js/core/*.test.js` (protocol) and `tests/e2e/` (two browsers). They cannot test whether a
person follows a procedure; that is what staged calls are for. Each script's "Automated test"
section names the checks.

## Template for a new script

```
# Scenario: <name>
Attacker: … · Channel: … · Target: … · Phase covered: …
## Setup
## Script        (table: step, scammer, exposed by, largest loss at this point)
## Pass condition (staged)
## Automated test
## Gaps
```
