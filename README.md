# P2PMFA
Person to person multi-factor authentication

Tools, procedures and off-the-shelf hardware that let two people who already know each other
prove who they are, expose an impersonator before harm is done, and cap the harm when the
deception is found late.

- **Procedures pack** (no software needed): [`site/`](site/) — hang up and call back, whoever
  made contact proves first, the money rule, a family safe word, permission to be rude.
- **ID app** (offline web app): [`app/`](app/) — pair in person by QR, rotating word codes per
  pair and per direction, request-bound checks, practice drills, a paper code grid for people
  without a smartphone.
- **Open protocol**: [`spec/protocol-v0.md`](spec/protocol-v0.md) with test vectors and an
  independent Python reference.
- **Deep links & self-hosting**: [`docs/links.md`](docs/links.md),
  [`docs/self-hosting.md`](docs/self-hosting.md).

Status: [`TASKS.md`](TASKS.md). Plan: [`todo/master_plan.md`](todo/master_plan.md).
Contributing: [`AGENTS.md`](AGENTS.md). License: MIT.

```bash
npm install
npm run serve      # app on :8710, site on :8711
npm test
```

## Not tried on real hardware

These were tested in browsers on a computer, with simulated phones, but not on real ones:

- hiding codes until the phone unlocks
- the account circle, and publishing encrypted notes, on the live site
- alerts while the app is in the background
- the listener on a real speakerphone call

If you see a problem there, please open an issue.
