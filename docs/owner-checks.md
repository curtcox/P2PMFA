# Phase 1: checks to run with people and phones

These checks need real devices and volunteers. Automated browser tests do not replace them.
Record results in `docs/security/`, including failures. Keep `STATUS.md` pending until there
is evidence for each exit criterion. Do not publish names, pair messages, codes or keys.

## Two phones, no network

Use one iPhone and one Android phone if available, with current browsers. Record phone model,
OS, browser version, date and the tested Git commit. Check that the deployed build contains
that commit's changes before testing.

1. On both phones open **https://app.p2pmfa.org**. Add it to the home screen, open the installed
   app and enter a name. Read About and record whether storage was kept.
2. Turn on airplane mode and separately turn off Wi-Fi and Bluetooth. Close and reopen the
   installed app. The welcome or home screen must still load.
3. On the first phone choose Pair with someone, then start. On the second choose join.
   Exchange the QR messages in person using the camera. Compare the confirmation words
   aloud before saving. Both phones must show the same words and “Paired in person”.
4. First person pretends to call. They show their words; the other checks them. Record
   whether the words match. Reverse roles and repeat.
5. Ask a special question for money. On the other phone enter its two words. Before showing
   any answer it must say MONEY and ask whether that person requested it. Choose No: no
   answer words should appear. Repeat with Yes in an agreed practice, and compare answers.
6. Refresh codes together, compare words and confirm on both phones. Repeat the checks.
   Close and reopen both apps while still offline and repeat again.
7. Generate a paper sheet. Print only when a printer is available; compare a few cells with
   the phone, use a square, and confirm it cannot be used a second time after reopening.
8. If device unlock is available in the tested build, enable it. Cancel an unlock and check
   that no codes appear. Unlock, leave the app, and return: it must lock again. Repeat
   offline after closing and reopening. Check both successful and cancelled unlocks.

Stop if either phone loses its pairs, needs the network, mislabels remote pairing, or shows
answer words before confirming the request. Record the exact step; do not clear storage
until any useful failure details have been collected. Never send a real payment.

Repeat storage checks after one day, one week and eight weeks without opening the app in
between the agreed checks. Record installation and storage-persistence status. These longer
checks inform the storage spike; they do not block recording the initial offline result.

## Five people over 65

Recruit at least five consenting volunteers; include people over 70 where possible. Explain
that the app is being tested, not their ability. They may stop at any time. Use pretend calls
and requests, never a surprise threat or real money.

Give each person one walkthrough: choose the caller's name, ask them for words, compare, and
choose the outcome. Teach “whoever made contact proves first” and demonstrate the money
question. Pair devices before timing; record how much help pairing itself needed separately.

After the walkthrough, ask each person to check a paired volunteer pretending to call them.
Start a stopwatch when the task is stated with the app on its home screen. Stop when the
participant records the outcome. Do not coach during the timed attempt. Record any help,
wrong turn, unreadable text or confusion. Repeat with roles reversed as a separate measure.

The plan's exit criterion is five people completing a check in **under 30 seconds** after
one walkthrough. Record each first attempt, including failed or assisted attempts. Do not
discard slow results or present a small convenience sample as proof of fraud prevention.
Separately try a mismatch and a money question; ask what they would do next.

| Participant alias / age band | Device / browser | First check seconds | Completed unaided | Wrong turns / feedback |
|------------------------------|------------------|---------------------|-------------------|------------------------|
| | | | | |

## Relay drill

Use the consenting three-person setup in [the relay script](scenarios/relay.md). Run it twice:
first only the called person follows the caller-proves-first rule, then only the real person
on the second call follows it. The relay must stop in both cases. Separately try the money
challenge: the real person must see MONEY and decline a request they never made. Record the
step where it stopped. An automated test proves the screen behavior, not that a person follows it.

## External security review (D8)

Choose an independent reviewer with applied cryptography and browser-security experience.
Agree a budget, scope and reporting arrangement directly; this repository does not commission
or contact anyone automatically. Keep the app in beta until the review and fixes are complete.

Provide the exact commit, `spec/protocol-v0.md` (especially §8), the Python reference and
vectors, `app/js/core/`, storage and service-worker code, the device unlock implementation if
present, disclosures, threat model and scenario scripts. Include the checks above and their
results. Ask for review of commitment binding, entropy and guessing limits, live relay,
challenge reuse, key storage, refresh rollback, enrollment and lost-phone recovery, local
unlock bypasses, cache updates and origin isolation. Review online features separately as
they arrive; a Phase 1 review does not cover Phase 2.

Ask for reproducible findings with severity and suggested remedies. Log date, scope, reviewer,
findings and fix commits in `docs/security/README.md`; verify each fix and document accepted
limitations. Never send a reviewer's private report to a public service without their agreement.
