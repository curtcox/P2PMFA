# Guarded line (S8)

A phone number you give out instead of your own. It runs as Twilio Functions on **your own
Twilio account**, in the United States only (owner decision D7). A hosted version waits for a
legal review.

**What it shares:** Calls to your guarded line go through your own Twilio account. Callers always hear that the call is screened and transcribed as text. No audio is recorded, and P2PMFA runs no server.
The full statement is [`../disclosures/guarded-line.json`](../disclosures/guarded-line.json).

## What a call sounds like

1. **Every caller hears the announcement first**, every time: the line is screened by an
   automated assistant and transcribed as text. The screener uses a synthetic voice, so an
   unknown caller never hears your voice until you choose to talk.
2. **Unknown callers say who they are and why they are calling.** Numbers in your allow list
   skip that question, but caller ID can be faked, so you are always told to ask for their words.
3. **Your phone rings with a whisper:** who it is, what they said, and any warning sign heard
   (gift cards, crypto, a courier, secrecy and so on). Press 1 to talk, 2 to send them away.
   If you do not answer, the caller hears that you are not available.
4. **While you talk, both sides are turned into text** and checked with the same rules as the
   app's red-flag checker. On a new warning sign:
   - the caller is put on hold and cannot hear you;
   - you are taken aside and told what was heard: press 1 to go back, or 2 (or hang up) to end;
   - each number in your circle list gets one call offering to join (they join with a tone).
5. **Afterwards**, if you turned export on, open
   `https://<your-functions-domain>/transcript-export`, enter your export token as the
   password, save the text file, and choose it in the app under "Check a suspicious message or
   call" → "Review a call transcript". If money or a code was shared, the app takes you to the
   get-help steps.

The screener never decides for you and never says "fraud". It can miss scams and mis-hear words.

## Set it up

You need a Twilio account with a US phone number, and the
[Twilio CLI with the Serverless plugin](https://www.twilio.com/docs/labs/serverless-toolkit).
Costs are Twilio's: the number, minutes for each leg (caller, you, circle), live
transcription per minute, and Sync. Check Twilio's current US prices before you start.

1. In the Twilio console create a **Sync service** and note its SID (`IS…`).
2. Open the app at `#/guarded-line` ("Guarded line" on the start screen). It checks your
   answers and makes the settings file on your device; save it here as `.env`. Or copy
   `.env.example` to `.env` and fill it in by hand. Keep `.env` out of version control.
3. From this folder run `twilio serverless:deploy`. Every Function except
   `transcript-export` is "protected": Twilio rejects any request without its own signature.
4. Point your Twilio number's **"A call comes in"** webhook at
   `https://<your-functions-domain>/incoming` (POST).
5. Call it from a phone that is not in your allow list and try a practice script from
   [`../docs/scenarios/`](../docs/scenarios/).

`.env` settings (all checked when a call comes in; any mistake means callers only hear the
announcement and "not set up yet"):

| Setting | Meaning |
|---------|---------|
| `OWNER_NUMBER` | Your real phone, US format `+12025550123`. |
| `OWNER_NAME` | How the screener names you to callers and your circle. Letters and spaces. |
| `ALLOW_LIST` | Optional. `+12025550188=Sam,+12025550199=Mom`. Skips the "who are you" question only. |
| `CIRCLE_NUMBERS` | Optional. Up to three numbers called once when a warning is heard. Ask them first. |
| `SYNC_SERVICE_SID` | Your Sync service (`IS…`). |
| `TRANSCRIPT_TTL_SECONDS` | How long text is kept, 600 to 604800. Default one day. |
| `EXPORT_TOKEN` | Optional, 32+ random characters. Empty keeps transcript export and `/transcript-review` off. |
| `SCREEN_VOICE` | Optional Twilio voice, default `Polly.Joanna`. |
| `ASK_FOR_WORDS` | Optional `true`/`false` (default `false`). When `true`, asks every caller (including saved numbers) for code words before ringing you; you still verify against your app or paper sheet. |
| `ELEVENLABS_VOICE_ID` | Optional ElevenLabs voice ID (10–40 letters/digits) for fixed, non-personal screening prompts only. |
| `ELEVENLABS_API_KEY` | Optional ElevenLabs API key. Used only when `ELEVENLABS_VOICE_ID` is also set; never sent caller speech or transcripts. |
| `GUARDED_NUMBER` | Optional US Twilio number (`+1…`), required only when `SLOWDOWN_TOKEN` is set. |
| `SLOWDOWN_TOKEN` | Optional, 32+ random characters. Enables `POST /slowdown-webhook` (H6 physical slow-down button, 10-minute cooldown). |

## Consent and the law

Some US states require everyone on a call to agree to it being recorded or transcribed. The line
announces itself on every call before anything is transcribed, and a caller who does not agree
can hang up. Tell the people in your circle before you add them. This is not legal advice.

## For developers

- `src/flow.js` is the pure call flow (TwiML text, rule decisions). It imports the app's
  `app/js/red-flags.js` and `app/js/guarded-line-config.js` (settings checks, shared with the
  app's setup screen).
- `assets/red-flags.private.js` and `assets/guard.private.js` are generated from those three files by `npm run guarded-line:write`;
  CI runs `npm run check:guarded-line`. Never edit them by hand.
- `assets/runtime.private.js` holds the Twilio REST and Sync helpers; `functions/` are thin
  endpoints. `test/` runs them against an in-memory Twilio stand-in (`npm test`).
- Design notes and limits: [`../docs/guarded-line.md`](../docs/guarded-line.md).
