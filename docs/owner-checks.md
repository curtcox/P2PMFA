# Checks to run with people and phones

These checks need real devices and volunteers. Automated browser tests do not replace them.
Record results in `docs/security/`, including failures. Keep their tasks in `TASKS.md` open until there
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

## Encrypted response notes on real phones

Run this after the tested build has been deployed. Use invented notes only.

1. Start response notes and add a short message. Choose **Save an encrypted copy of my notes**,
   then make the copy. Save both files. Confirm that you can find them in the phone's Files
   or Downloads app, and move the opening key to a separate safe place.
2. Give both files to the second phone for this test. Load **Open encrypted notes** at
   `https://app.p2pmfa.org/#/evidence` before disconnecting. It should not ask for a name or pairing.
3. Put that phone in airplane mode with Wi-Fi off. Choose both files and open them. Check
   every line, including accented words. Try a key from another export: no text should appear.
4. Close the notes with the screen's button. Both file choices and the opened text must clear.
   Open them again, leave the screen, then return: neither the text nor selected files may remain.
5. If device unlock is on, open the notes and leave the app. Returning must show the lock
   instead of the opened text. After unlocking, choose the files again.

Record file-picker, download and sharing problems separately from the code-check timing.
Playwright's WebKit offline switch also blocks local file reads, so its automated file tests
block network requests instead. They do not replace this real airplane-mode test.

## Five people over 65

Before the timed check, separately try **What this app sends** on the installed app while
offline. Local features should say **On this device**; online alerts should say **Off** before consent. Expand its details and check that the
text is readable without sideways scrolling. Choose **Stop all app sharing**, close and
reopen the app, and confirm local checks and notes still work. Online alerts require separate
setup and consent; verify they do not reconnect automatically. This does not test an alert,
provider connection or enforced wait. Record any
confusion between stopping sharing and deleting notes or cancelling a service's protection.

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
unlock bypasses, cache updates and origin isolation. Include `spec/evidence-v1.md`, its vectors
and reference reader, `app/js/evidence.js` and the evidence screens when reviewing encrypted
note export. Review online features separately as
they arrive; a Phase 1 review does not cover Phase 2.

Ask for reproducible findings with severity and suggested remedies. Log date, scope, reviewer,
findings and fix commits in `docs/security/README.md`; verify each fix and document accepted
limitations. Never send a reviewer's private report to a public service without their agreement.

## Online features on production

Automated checks run these against local copies of the deployed services. This is the first use
with real accounts, so use invented text and small limits. Two people need a pairing made in
person, and each needs a funded devicebasedauth.org account linked to subetha.us.

1. Set up online alerts both ways (`docs/online-alert-setup.md`). Record each approval shown, its
   price and its monthly limit. Both practice messages must arrive.
2. Ask for a callback, check for it on the other phone, and open it with the network off.
3. Ask a signed question. Answer Yes, then change it to "that's not me". Both phones must warn.
4. Linked to cronly.org: schedule a practice reminder, check that it was stored, then schedule
   another and cancel it. Only the first may arrive.
5. Linked to hashbin.org: publish the invented practice file through a circle of two helpers.
   It must wait for both helpers and for the full waiting time.
6. Remove this app's device in DBA and time how long until the app is refused. Then sign in again:
   DBA must ask for a new approval, and the app must work after it.

An account circle also needs HashBin's `CIRCLE_ACTIVATION` switched on first; until then its setup
is expected to say it is unavailable.

## DBA and background browser alerts

Use two consenting people and private practice topics. Follow `docs/background-alerts.md`.
Confirm the
DBA popup shows this exact app origin, topic permissions and chosen monthly cap; the app must
not receive a credential or request an admin/session grant. Reconnect with a wider approved
device and confirm old unmatched background registrations are marked for review.

On real iOS (home-screen installation) and Android devices, verify notification permission,
quoted prices, registration readback and the generic **Open P2PMFA** preview. Lock the device
and close the app, send a practice, then unlock to open it. Repeat with denied permission,
expired/revoked device access, offline delivery, key refresh and full storage. Stopping sharing
from another tab must suppress later pushes and preserve local inbox access. Verify browser
unsubscribe separately from confirmed SubEtha endpoint removal and ongoing endpoint rent.
Record timing and failure outcomes; native notification display and push-vendor delivery are
not proved by the headless tests. No staged two-minute human-reach result is claimed yet.

Agree on a staged call
with both people beforehand. Use the already verified route, never a surprise emergency.
Start timing at **Slow down**, then choose **Ask [name] to call back**, consent, connect and
separately send. The receiving person opens the alert and calls the number they already had.
Stop timing when the two people are speaking; a service receipt or notification alone does
not count as human reach. Record failures and all connection steps in the elapsed time.
Repeat a lost-reply case: reconnect and check the saved receipt without sending again.
These manual measurements remain pending until recorded against the deployed commit.

## Speakerphone listener

1. On a desktop or Android Chrome with on-device speech available, open `#/listen`, get the
   speech pack if asked, then turn on airplane mode (or disconnect the network).
2. Play a scenario script from `docs/scenarios/` through a second phone on speaker. Confirm
   the warning appears before the payment step and that no line is shown after leaving.
3. Repeat with an ordinary family call; note any false warning.
4. On iPhone Safari, confirm the screen says listening is off and typed lines still work.
Record browser, version, and how many lines were mis-heard.

## Guarded line

Needs your own Twilio account and a spare US number (`guarded-line/README.md`).
1. Deploy with a Sync service, your phone as `OWNER_NUMBER`, a second person's phone in
   `CIRCLE_NUMBERS` (with their agreement) and an `EXPORT_TOKEN`.
2. From a third phone, call the guarded number. Confirm the announcement plays first, the
   whisper names what you said, and pressing 2 sends the caller away.
3. Call again, press 1, and read the "family emergency" scenario script. Confirm the caller is
   held, you hear the warning privately, the circle phone rings once, and pressing 1 rejoins.
4. Export the transcript and load it in the app's transcript review. Confirm it reaches the
   get-help steps when the script says money was sent.
5. Note Twilio's charges for the test and how long each step took.
