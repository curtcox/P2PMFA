# Red-flag rules evaluation (S7 / A9)

Method and test set for the offline rules-first checker in [`app/js/red-flags.js`](../app/js/red-flags.js),
checked automatically on every `npm test` run by [`app/js/red-flags.test.js`](../app/js/red-flags.test.js).

## Method

- **Positive set:** all 10 scam scenario scripts in [`docs/scenarios/`](scenarios/README.md).
  For each script, the numbered rows of the "Scammer says or does" column are fed cumulatively
  step by step into `evaluateRedFlags({ text })`. We record the first step that triggers
  `level === 'pause'` and compare it against the first step whose "Largest loss at this point"
  column is not `None`.
- **Negative set:** 15 ordinary family messages in `app/js/red-flags.test.js`, including
  intentionally close phrasing ("Don't tell Mom about her surprise birthday party", "new phone
  case", "heading to the bank", "birthday card", "courier drop off", "refunded the extra seat
  fee", "stuck in traffic").
- **No AI model:** deterministic regular-expression rules only, running locally in memory.

## Results (current build)

| Scenario | First flagged step | First loss step | First matched rule(s) |
|----------|-------------------|-----------------|-----------------------|
| `account-takeover-messaging.md` | 2 | 6 | `urgent-money-story` |
| `coached-victim.md` | 1 | 3 | `secrecy` |
| `fake-bank.md` | 3 | 4 | `stay-on-line` |
| `fake-police.md` | 3 | 5 | `secrecy` |
| `family-emergency.md` | 3 | 7 | `secrecy` |
| `lost-phone-recovery.md` | 1 | 2 | `remote-re-pair` |
| `new-number-text.md` | 1 | 5 | `new-number` |
| `relay.md` | 1 | 7 | `share-code` |
| `tech-support.md` | 1 | 3 | `remote-access` |
| `virtual-kidnapping.md` | 2 | 5 | `secrecy`, `stay-on-line` |

- **Scenario scripts flagged at or before first loss step:** 10 / 10.
- **False alerts on the 15 ordinary family messages:** 0 / 15.
- **Gift cards named as payment without a verb** ("bail money in gift cards", "paid with gift cards", "the bond is $2,000 in Target gift cards"): 5 / 5 flagged; 3 / 3 ordinary gift-card messages (thank-yous, birthday presents) not flagged. Added 2026-12-03 after the guarded-line work found the gap; the scenario table above did not change.
- **Multi-line transcript / exported-chat review (`evaluateTranscript`, S9 offline core):** 10 / 10 scenario transcripts flagged; 0 false alerts on the 15-line benign family chat log; post-loss indicators escalate directly to S5 golden-hour get-help steps.

## Stated limits

These numbers apply only to the 10 written scenario scripts and 15 benign test messages listed
above. They are **not** a claim of real-world detection accuracy. Rules can miss rephrased,
non-English or novel scams, and unusual ordinary messages can still trigger a rule. A match is
always presented as a calm suggestion to pause and verify another way, never as a verdict of
fraud.
