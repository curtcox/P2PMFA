# Call log monitor (S9)

Open **Review saved call logs and transcripts** from the home screen or `#/call-log` (also
linked from `#/red-flags` and `#/guarded-line`). Everything in the app runs on this device and
clears when you leave; nothing is sent over the network.

## Local batch review and S5 handoff

- Choose up to **10 plain-text files** at once (`.txt`, `.log`, or `.csv`, at most 512 KiB per
  file and 2 MiB total): guarded-line transcripts, voicemail text, or exported chats.
- Each file is checked in memory by the same rules as `#/red-flags` (`app/js/red-flags.js`),
  line by line and across adjacent line pairs.
- If warning signs or signs of completed payment or access sharing appear, the screen shows calm
  next steps and offers **Start get-help notes with this summary** (or **Add this summary to my
  get-help notes**).
- That explicit action saves only the **file names, flagged line counts, and matched warning
  titles** into your private local response notes (`#/response`). Raw transcript quotes are never
  copied, so passwords, PINs, or account numbers in a transcript stay out of saved notes.

## Optional Cronly automation (your own accounts)

Inside the expandable **Optional: set up automatic checks on your own Cronly account** section,
the screen generates reviewable JSON definitions offline for you to paste into your own Cronly
account:

1. **Periodic guarded-line transcript check**: a scheduled Cronly HTTP POST to your own guarded
   line's `/transcript-review` Function (`guarded-line/functions/transcript-review.js`), authenticated
   with your `EXPORT_TOKEN` stored as a Cronly secret. That endpoint runs the same rules across up
   to 10 recent saved calls in your Twilio Sync service and returns only warning counts and titles
   as JSON — never raw transcript lines.
2. **Periodic family check-in or practice drill (P7)**: a scheduled Cronly job posting a browser
   check-in reminder to your private SubEtha topic every 1–30 days so a missed check-in or drill
   is noticed early.

The app never creates Cronly jobs, stores Twilio credentials, or contacts Cronly or Twilio from
`#/call-log`. Stopping Cronly checks or leaving `EXPORT_TOKEN` empty stops automated review
immediately.
