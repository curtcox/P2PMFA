# Speakerphone listener (S10, H7)

`#/listen` listens to a call on speaker and checks each heard line with the same offline rules
as the transcript review (`app/js/red-flags.js`). It is for a person who wants a second pair of
ears during a call, on the same phone or an old phone or tablet on the counter (H7).

## What it does

- **Announces itself.** The screen shows a sentence to say to the caller. Start stays disabled
  until the person ticks "I told the caller this app is listening". There is no hidden mode.
- **On-device only.** Some browsers, Chrome among them, send speech recognition audio to a
  server by default. `app/js/listener.js` requires the on-device setting (`processLocally`,
  with `SpeechRecognition.available()`/`install()`). If the browser lacks it, or does not keep
  `processLocally === true` after it is set, listening stays off and the person can type
  lines instead. Safari and Firefox currently fall into this case.
- **Speech pack.** When the browser reports `downloadable`, a "Get the speech pack" button
  calls `install()`. The browser fetches the pack from its maker; the app sends nothing.
- **Calm warnings.** New warning signs show the next step and links to slow-down or get-help
  (S5 when there are signs of a completed payment or shared code). The phone vibrates once
  where supported. It never says "fraud".
- **Bounded and forgotten.** At most 400 lines of 500 characters in memory; warnings stay raised
  after their line scrolls out. Recognition restarts after silence, stops after one hour, and
  stops when the page is hidden. Leaving or Clear wipes everything. Nothing is stored.

## Disclosure

`disclosures/listener.json`. `npm run check:disclosures` now treats any
`SpeechRecognition`/`webkitSpeechRecognition` use as something a statement must declare. The
app's `Permissions-Policy` allows `microphone` and `on-device-speech-recognition` for its own
origin only.

## Tests and limits

`app/js/listener.test.js` covers bounds, warning persistence, the fail-closed on-device check,
restarts, errors and the time limit. `tests/e2e/listen.spec.js` drives the screen with a
stand-in recognizer (headless browsers have no microphone): announcement gating, warnings,
stop, clear-on-leave, a browser that will not keep speech local, typed fallback and the
speech-pack button.

Not yet checked: real recognition quality on speakerphone audio, accents and noise; how long
real browsers keep listening; and whether people over 70 can use it during a call. Rules can
miss scams and will mis-hear words; the screen says so. Owner checks are in
[`owner-checks.md`](owner-checks.md#speakerphone-listener).
