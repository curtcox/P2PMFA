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
  into `assets/red-flags.private.js`, and `app/js/guarded-line-config.js` + `guarded-line/src/flow.js`
  into `assets/guard.private.js`; CI fails if either asset is stale. Each final line is checked
  together with the previous line, like the app's transcript review.
- **One set of settings checks.** `app/js/guarded-line-config.js` is used by the app's offline
  setup screen (`#/guarded-line`), which makes the `.env` file, and by the Functions, so the
  screen never produces a file the line refuses.
- **Fails closed.** Any bad setting gives callers only the announcement and "not set up yet".
  US numbers only. Call SIDs are checked before they appear in names or URLs. Caller speech is
  XML-escaped before it is spoken to the owner.
- **Signed webhooks.** All Functions except `transcript-export`, `transcript-review` and
  `slowdown-webhook` are protected, so Twilio checks its request signature. Export/review are off
  unless `EXPORT_TOKEN` (32+ chars) is set, and the physical slow-down webhook is off unless
  `SLOWDOWN_TOKEN` (32+ chars), `GUARDED_NUMBER` and `CIRCLE_NUMBERS` are set; all tokens are
  compared in constant time.

## How it meets the plan

| Plan item | Here |
|-----------|------|
| Announces itself | Fixed announcement before any screening or transcription, on every call. |
| Screens unknown callers | Spoken name and reason, read to the owner with any warning sign. |
| Can ask for a code | Optional `ASK_FOR_WORDS=true` asks every caller (including saved numbers) for code words before ringing the owner, who verifies against their app or paper sheet (no pair secrets stored on Twilio). |
| Transcribes, detects | Live text of both sides, checked by the app's rules. |
| Can hold a call | Caller is held while the owner hears the warning privately and chooses. |
| Brings in a circle member | Up to three numbers called once per call; they join with a tone. |
| Optional synthetic voice | Twilio text-to-speech by default, or optional user-owned ElevenLabs voice (`/speak`) for fixed, non-personal screening prompts only (never caller speech or transcripts). |
| Runbook & S9 review | Export the text (`/transcript-export`), run periodic JSON rule summaries (`/transcript-review`, titles/counts only), or scan multiple logs in `#/call-log` with explicit summary handoff to `#/response`. |
| Physical slow-down button (H6) | Optional `/slowdown-webhook` (Bearer `SLOWDOWN_TOKEN`, 10-minute Sync cooldown) calls each circle member asking them to call back on a known number. |

## Not done yet

- No real call has been placed through it. Tests drive the Functions against an in-memory
  Twilio stand-in (`guarded-line/test/`). The Phase 4 exit, a staged scam call on a real number,
  is an owner check ([`owner-checks.md`](owner-checks.md#guarded-line)).
- SMS alerts are not used (US 10DLC registration). No DBA sign-in or SubEtha voice bridging.
- Legal review before any hosted version. Twilio's (and, if enabled, ElevenLabs') own data handling and retention apply.
