# Guarded line design notes (S8)

Owner decision D7 (taken 2026-12-03): bring-your-own Twilio, United States first, always
announced. A hosted version needs a legal review first. Setup and the call flow for users are in
[`../guarded-line/README.md`](../guarded-line/README.md).

## Shape

- **No P2PMFA server.** Twilio Functions and Twilio Sync in the owner's own account. Twilio
  real-time transcription (`<Start><Transcription>`, both tracks, final results only) turns
  speech into text; nothing uses `<Record>`.
- **One conference per call** (`gl-<caller CallSid>`). The caller waits in it with
  `startConferenceOnEnter=false` and `endConferenceOnExit=true`. The owner and circle members
  join with `endConferenceOnExit=false`, so the owner can be taken aside without ending the
  call. The owner leg's status callback ends the caller's call, or tells an unanswered caller
  the owner is not available.
- **Per-call state** is one Sync document, updated with optimistic `ifMatch` revisions, so
  concurrent transcription callbacks raise each warning once and hold/call the circle once.
  Transcript lines go to a Sync list. Both expire after `TRANSCRIPT_TTL_SECONDS`.
- **The same rules as the app.** `scripts/build-guarded-line.mjs` bundles `app/js/red-flags.js`
  with `guarded-line/src/flow.js` into one CommonJS asset; CI fails if it is stale. Each final
  line is checked together with the previous line, like the app's transcript review.
- **One set of settings checks.** `app/js/guarded-line-config.js` is used by the app's offline
  setup screen (`#/guarded-line`), which makes the `.env` file, and by the Functions, so the
  screen never produces a file the line refuses.
- **Fails closed.** Any bad setting gives callers only the announcement and "not set up yet".
  US numbers only. Call SIDs are checked before they appear in names or URLs. Caller speech is
  XML-escaped before it is spoken to the owner.
- **Signed webhooks.** All Functions except `transcript-export` are protected, so Twilio checks
  its request signature. Export is off unless `EXPORT_TOKEN` (32+ characters) is set, and asks
  for it as a Basic-auth password, compared in constant time.

## How it meets the plan

| Plan item | Here |
|-----------|------|
| Announces itself | Fixed announcement before any screening or transcription, on every call. |
| Screens unknown callers | Spoken name and reason, read to the owner with any warning sign. |
| Can ask for a code | The owner is reminded to ask for their words; allow-listed caller ID is never proof. |
| Transcribes, detects | Live text of both sides, checked by the app's rules. |
| Can hold a call | Caller is held while the owner hears the warning privately and chooses. |
| Brings in a circle member | Up to three numbers called once per call; they join with a tone. |
| Optional synthetic voice | The screener uses a Twilio text-to-speech voice. ElevenLabs is not wired in. |
| Runbook from the transcript | Export the text; the app's transcript review links to the get-help steps. |

## Not done yet

- No real call has been placed through it. Tests drive the Functions against an in-memory
  Twilio stand-in (`guarded-line/test/`). The Phase 4 exit, a staged scam call on a real number,
  is an owner check ([`owner-checks.md`](owner-checks.md#guarded-line)).
- SMS alerts are not used (US 10DLC registration). No DBA sign-in or SubEtha voice bridging.
- Asking the caller for words automatically (keypad words or an H2 grid cell) is not built; the
  owner asks.
- Legal review before any hosted version. Twilio's own data handling and retention apply.
