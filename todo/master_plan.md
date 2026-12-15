# P2PMFA master plan

Person-to-person multi-factor authentication: tools, algorithms, procedures and (off-the-shelf)
hardware that let two people who already know each other prove who they are, expose an
impersonator before harm is done, and cap the harm when the deception is found late.

Status: written 2026-12-02; Phases 0–1 built (see `TASKS.md`). Written to be picked up cold. It follows
the conventions of the sibling repos (`device-based-auth`, `hashbin.org`, `cronly`, `subetha`):
design in `todo/`, finished work moves to `done/`, one `STATUS.md` once there is something to
track.

## 1. Owner decisions taken (2026-12-02)

| Question | Choice |
|----------|--------|
| First audience | **Families first.** Relatives and close friends, usable by non-technical and older people. Businesses later. |
| First client | **Web app first, native later.** Same Cloudflare Workers + vanilla JS stack as the siblings. |
| How far monitoring may go | **Each user decides.** Everything is open source and transparent. Every feature must state plainly what is disclosed to whom, and users can change their minds. Users may route calls through services such as Twilio or ElevenLabs if they choose. |
| Hardware | **Off-the-shelf only.** No custom electronics. |
| Phase 2 money (D3) | **Accepted 2026-12-02.** Free local core; metered alerts and voice at cost through users' own accounts. |
| Sibling enhancements (D9) | **Accepted 2026-12-02.** Add matching plan items in the sibling repos for §8 dependencies. |
| Signet (D1) | **Accepted 2026-12-15.** Own spec and MIT code, no AGPL code copied; ask the maintainer about a compatible code derivation (draft: [`docs/signet-outreach.md`](../docs/signet-outreach.md)). |
| Alert escalation | **Decided 2026-12-15.** Alerts stay live, then push. No texts or calls for now; revisit after the production and phone checks. |
| Delayed weakening | **Accepted 2026-12-02.** Announce a change, wait 24 hours, then apply automatically. The old circle cannot veto its own removal. Stopping disclosure is immediate. New approval authority that weakens an existing quorum gets the same delay. An authenticated DBA dashboard device may start the full 24-hour circle exit without fresh sign-in, including after losing other factors; a stolen authenticated device could also announce that exit. |

Open decisions are listed in §12.

## 2. Vocabulary

| Term | Meaning |
|------|---------|
| **Pair** | Two people who have exchanged keys. Each pair has its own secrets; nothing is shared across pairs. |
| **Circle** | The people one person has chosen to help protect them. A circle member can be alerted, and can approve or veto things that person has asked them to. |
| **Verifier / prover** | In one check, the verifier asks "is this really you?" and the prover answers. Most checks run both ways. |
| **Check** | One run of a verification, with a result: verified, failed, declined or unanswered. |
| **Slow-down** | A state a person enters (by button, by a failed check, or by a detector) in which pre-agreed waits and approvals apply. |
| **Trust level** | How a pair was established: in person (highest), remote with a vouching circle member, remote only (lowest). Always shown. |

## 3. What the research says, and what it means for the design

Three research passes were run for this plan (threat landscape, prior art, platform and legal
feasibility). Sources are in §13, with a note on how far each was checked. Figures marked *
anywhere in this document come from secondary reports.

| Finding | Design consequence |
|---------|--------------------|
| People cannot reliably tell a cloned voice from a real one (clones judged "same person" about 80% of the time), and automated deepfake detectors lose about half their accuracy on real-world audio. | Never rely on recognizing a voice or face, by a person or by software. Identity rests on keys exchanged earlier and on secrets, not perception. |
| Scammers win by urgency, isolation and coaching ("don't hang up", "don't tell the bank"). In a 15,900-person trial, ordinary warnings cut payments to fraudsters by 18% and stopped working by the third exposure; a risk-triggered warning with a "cancel / postpone / call my bank" choice cut them by 81–94%. | Protection that depends on the victim's own initiative mid-panic is weak. Triggers should come from the other person, the circle, or a detector, and the response should be an easy way to postpone, not a lecture. |
| Victims are coached past bank warnings and friction they can waive themselves. | Waits and approvals must be set up beforehand and must not be waivable by the person on the call. Weakening protection is slow and announced; strengthening is instant. |
| Static knowledge questions fail: acquaintances guessed 17% of answers and owners forgot 20% within six months. Auto-generated questions from phone history were answered correctly only 64% of the time. | Relationship knowledge is a useful extra signal that a person judges. It is never the only gate for a risky action, and a wrong answer leads to another factor, not an accusation. |
| A code read aloud can be relayed live by a scammer who has the real person on another call. | Codes are per pair and per direction, the person who made contact proves first, and codes for risky requests are bound to the request, which is shown on the prover's screen. |
| Recovery and re-enrollment are how attackers get in (the 2023 casino and 2025 retailer breaches both went through helpdesk resets). | A lost phone means pairing again in person, or approval by several circle members plus a delay and a notice to the old device. |
| No third-party app can hear an ordinary cellular call on iOS, or on Android through Google Play. | Real-time listening needs speakerphone, a second device, or a call the user routes through a line the tool controls. After-the-fact review and friction are cheaper and come first. |
| Google shipped Scam Detection and, in June 2026, fake-call detection that silently asks a contact's phone whether it is really calling (Phone by Google on both ends). Signet, an AGPL Android beta, already does pairwise in-person pairing with rotating words. Several closed apps show rotating family codes. | "Rotating codes on two phones" is not new. What is missing is the rest: cross-platform web, combining factors, slow-down and limits, recovery, people without smartphones, an open spec, and procedures. Interoperate where possible (§12 D1). |
| The money in known-person fraud is in business email compromise ($3.05B in the US in 2025) and in institution impersonation (tech support $2.13B, government $798M). Family-emergency scams are far smaller in reported losses but badly under-measured. | Families first is a choice for reach and simplicity, not for dollar volume. The slow-down and limits layers must also cover "the bank" or "the police" calling, and a business track follows (§10 Phase 6). |
| Speed and a second person cap the damage: the FBI froze 58% of wire losses reported quickly, and UK bank-branch interventions stopped £58.8M in 2025. Crypto kiosks, cash and gold are final. | A "golden hour" response runbook and circle alerts are worth as much as detection. |
| Recording and voiceprint law is unsettled (all-party-consent states, lawsuits against AI notetakers, Illinois biometric law). Play forbids monitoring apps aimed at adults. | Listening is opt-in, announced to the other party, on-device by default, with no voiceprints and no stored third-party audio unless the user chooses otherwise. Oversight is the protected person's own delegation: visible, minimal and revocable. |

## 4. Threat model: how impersonators get past checks, and the counter to each

| Bypass | Counter (item ids from §6) |
|--------|----------------------------|
| Cloned voice, live deepfake video | Keys and codes instead of perception (A1–A4). Liveness challenges only as advice (A10). |
| Spoofed caller ID, "this is my new number" | Identity is bound to paired keys, never to a number. Call-back rule (P1). |
| Real number or messaging account taken over (SIM swap, account takeover) | Pair secrets live on the device, not the account. Side-channel check goes to the paired device (S3). Never SMS as a factor. |
| Personal facts harvested from social media and breaches | Private single-use prompts (A5). Knowledge is never the sole gate. |
| Urgency, secrecy, "stay on the line" | Slow-down (S2), pre-committed waits (A7), circle alert to someone not on the call. |
| Coaching the victim to lie or to waive protection | Non-waivable commitments; approver outside the call; weakening is delayed and announced (A7). |
| Live relay: getting the real person to produce the code | Per-direction codes (A2), caller proves first (P2), request-bound challenge shown on the prover's screen (A3). |
| Getting enrolled as the trusted person | In-person pairing by default (A1), visible trust levels, circle vouching for remote pairs. |
| Attacking recovery ("I lost my phone") | Re-pair in person, or m-of-n circle approval + delay + notice to the old device (A7, A8). |
| Stolen or borrowed unlocked phone | Biometric unlock to show codes; revoke the device; delays on setting changes (A8). |
| A circle member or relative is the attacker | Per-pair secrets, no group secret. m-of-n. The protected person sees every approval and every watcher. |
| Fake copies of our own app or site | All three domains owned (§9). Builds published by hash with provenance (§8). The tools never send a link that asks for a code. |
| Pretending to be an institution, not a person | The money rule (P3) applies to any caller. Official-number lookup. Institution pairing later (Phase 6). |
| The victim never opens the tool | Triggers from the other party and the circle; physical cues (H2, H3); routine drills (P7). |
| Too many alerts, so they get ignored | Few, high-precision alerts. No alert without a next step. |

Stated limits. These tools cannot pause a bank payment from outside the bank, cannot stop cash,
gold or crypto-kiosk payments once made, and do not defend against someone physically present
and coercing the user. No claim of detection accuracy is published without test evidence.

## 5. Principles

1. **Keys and procedures over perception.** No factor depends on recognizing a voice or a face.
2. **Local first.** Pairing and code checks work with no server, no account and no network.
3. **Layers.** Identify, notice, slow, limit, recover. Each layer assumes the one before it failed.
4. **The protected person owns everything.** They choose their circle, see every watcher and every disclosure, and can stop any data flow at once.
5. **Asymmetric change.** Adding protection is instant. Removing an approver or shortening a wait takes effect after a delay and tells the rest of the circle. Stopping what someone can *see* is always instant; only what they must *approve* lapses slowly. This serves both the coached victim and the person with a controlling relative.
6. **Say what leaves the device.** Each feature has a plain statement: what is sent, to whom, how long they keep it, how to stop. The statement is a file in the repo and CI checks that the feature's network calls match it.
7. **Fail toward caution, not accusation.** An unanswered or failed check means "slow down and use another factor", never "this person is a fraud".
8. **Words, not digits. Minutes, not settings.** A check takes under 30 seconds and is designed with people over 70.
9. **Open and verifiable.** Open source, open spec with test vectors, published builds users can verify, an external audit before the word "beta" is dropped.
10. **No custom cryptography.** Standard primitives, reviewed libraries, and a written protocol others can implement.

## 6. Ranked catalog

Ranked within each kind by expected harm prevented per unit of effort, for families using a web
app, weighted by whether the item still works when the victim is panicked or coached. Effort:
S (days), M (weeks), L (months). §7 gives one overall order across kinds.

### 6.1 Software

| Rank | Id | What | Why this rank | Effort | Builds on |
|------|----|------|---------------|--------|-----------|
| 1 | S1 | **ID app.** Pair in person by QR; per-pair rotating word codes; request-bound challenge for risky requests; trust levels; drill mode; printable card generator. Installable web app, works offline. | The core factor. Defeats voice clones, spoofed and hijacked numbers. No server needed. | M | A1–A3, A8; SubEtha edge QR |
| 2 | S2 | **Slow-down button.** One tap gives a script to say, starts the pre-agreed wait, alerts the circle ("call them now"), and walks a short checklist. Also entered automatically by a failed check or a detector. | Answers urgency and isolation directly. Brings in a second person. Works against any scam type, including fake institutions. | M | A7; SubEtha alerts; cronly timers |
| 3 | S3 | **Side-channel check ("Is this really you?").** The verifier's app asks the other person's paired device. The real person answers yes, or "that's not me", which warns both ends. | Needs no action from the caller's side to expose a spoof, and tells the impersonated person at once. | M | A4; SubEtha E2EE topics |
| 4 | S4 | **Circle approvals and waits.** m-of-n approval and cancellable delays for recovery, weakening settings, and any action the user chose to protect. | Makes friction non-waivable by the person on the call. Closes the recovery attack path. | M–L | A7; DBA gates (§8) |
| 5 | S5 | **Golden-hour runbook.** Guided damage control after a suspected loss: bank fraud line, recall request, official reports, credit freeze, revoke devices, rotate pair secrets, timeline for bank and police. | Fast reporting recovers real money. Cheap to build. | S–M | P6; hashbin for the evidence bundle |
| 6 | S6 | **Disclosure panel.** Per feature: off / on this device / my own provider account / hosted. Shows what goes where and a history of what was sent. One switch stops everything. | Required by the owner's monitoring decision. Must exist before the first feature that sends anything off the device. | M | Principle 6 |
| 7 | S7 | **Red-flag checker and shared-text review.** A short "what is happening?" checklist, and review of a message, screenshot or transcript the user shares into the app. Rules first, a model second if the user turns one on. | Works on the web today with no access to calls. High-precision triggers: gift cards, crypto kiosk, courier pickup, remote-access app, secrecy, "new number". | M | A9; S6 |
| 8 | S8 | **Guarded line.** A phone number the user chooses to route calls through, on their own Twilio account or a hosted one. Announces itself, screens unknown callers, can ask a caller for their code, transcribes, detects, can hold a call and bring in a circle member. Optional synthetic voice (for example ElevenLabs) for the screener, so an unknown caller never gets a sample of the user's voice. | The only way to get real-time protection on ordinary calls without native privileges. Higher cost, consent and telecom work. | L | SubEtha voice (enhancement); S6; A9 |
| 9 | S9 | **Call log monitor.** Reviews transcripts and logs the user provides (guarded-line transcripts, exported chats, voicemail text) and starts S5 when it finds signs the user was scammed. | Caps harm when everything earlier failed. Depends on having transcripts, so it follows S8. | M | A9; cronly jobs; S5 |
| 10 | S10 | **Speakerphone listener.** The app on the same or a second device listens to a call on speaker, with on-device speech recognition and the same rules. Announces itself. | Real-time detection with no telecom setup, but clumsy and the user must start it. | M | A9; on-device speech recognition |
| 11 | S11 | **Native apps.** Android first (pre-ring call screening for non-contacts, hardware keystore, Bluetooth), then iOS (unknown-sender SMS filter, Secure Enclave). | Unlocks platform hooks the web lacks. Deferred by owner decision. | L | SubEtha Rust core and mobile SDKs |
| 12 | S12 | **Small-business and institution tools.** Payment-change verification, dual approval, meeting plug-in, and pairing between a customer and a named banker or advisor. | Where the reported losses are. A different audience and sales motion. | L | Everything above |

### 6.2 Algorithms and protocols

| Rank | Id | What | Notes |
|------|----|------|-------|
| 1 | A1 | **In-person key agreement.** X25519 exchange by QR in both directions, a commitment so neither side can steer the result, and a short phrase both read aloud to confirm. Records the trust level. | Sound and Bluetooth (SubEtha edge) as alternatives to QR. Remote pairing exists but is labeled lower trust. |
| 2 | A2 | **Per-pair, per-direction rotating word codes.** Keys derived from the pair secret (HKDF), a keyed hash over the time window, shown as a few words. Each side shows different words. | Works offline. No group secret, so no member can pose as another. |
| 3 | A3 | **Request-bound challenge-response.** The verifier picks the kind of request (money, a code or password, "come get me", other); the challenge words encode it; the prover's screen says "They are checking a MONEY request" before giving the answer words. | Makes live relay visible to the real person. Used for anything risky; A2 alone is for everyday checks. |
| 4 | A4 | **Side-channel presence check.** A signed, end-to-end encrypted question to the paired device with three outcomes: yes, not me, no answer. Never a bare "Approve" prompt; the question states the request. | "No answer" is not a pass. It leads to slow-down. |
| 5 | A7 | **m-of-n approval with a cancellable time lock.** Any one named approver can veto. Timeouts settle as "deny" for approvals and as "allow" for pure waiting periods. Weakening changes are delayed and announced. | Maps onto DBA's gate engine (`on_timeout`, veto) with new gate kinds (§8). |
| 6 | A8 | **Key storage, ratchet and recovery.** Non-extractable keys, hardware-backed where the platform allows; the pair secret moves forward after each online contact so an old copy stops working; recovery by re-pairing or A7. | Web key storage needs a spike (§11). |
| 7 | A5 | **Relationship-knowledge prompts.** At pairing, and whenever they like, a pair records private prompts only they would know. Stored only on their two devices. The app suggests one; a human judges the answer; each prompt is used once. The app also coaches good improvised questions: recent, never posted, not in any record. | The factor everyone has even with no device. Supplementary only (see §3). |
| 8 | A9 | **Risk scoring.** A failed or declined check is the strongest signal. Then high-precision rules. Then an optional model on text, where the user chose to allow it. Output is always a next step, never a bare score. | Published research shows high recall but 0.70–0.77 precision on synthetic calls, so rules lead. |
| 9 | A6 | **PAKE (CPace) for remote pairing and for comparing a safe word** without saying it. One guess per run; failed attempts are shown to both people. | CPace is still an IETF draft and no audited library was found. Needs review before use. |
| 10 | A10 | **Human liveness challenges** for video (turn to profile, hand across face) and voice (whisper, sing a line). Kept as an updatable playbook. | Advisory. Published results: people about 89% on video challenges, and the methods will age. |
| 11 | A11 | **Machine channels inside a call.** Data-over-sound in the telephone band, and a QR code shown to the camera on a video call. | Research spike. SubEtha's modem uses 2–5 kHz, mostly outside a narrowband call. A held-up QR proves the device is present, not the face. |
| 12 | A12 | **Synthetic voice or video detection.** | Unreliable on phone audio. At most a weak input to A9. Never shown as a verdict. |
| 13 | A13 | **Duress phrase / open duress.** No-software duress phrase procedure (added to P4); no covert or circle-alerting software variant. An honest "open duress" screen result stays deferred pending real-user evidence (see `docs/abuse-analysis-duress.md`). | Covert variant rejected 2026-12-08 (D6). Never promised to be undetectable. |

### 6.3 Procedures and practices

These need no software and can be published first. Each becomes a printable and a screen in the app.

| Rank | Id | What | Why |
|------|----|------|-----|
| 1 | P1 | **Hang up and call back** on the number you already had, never one you were just given. | Universal advice; defeats spoofing. Fails only if the real number is hijacked, which S3 covers. |
| 2 | P2 | **Whoever made contact proves first.** Never read a code to someone who called or messaged you. | If either person follows it, a live relay deadlocks. |
| 3 | P3 | **The money rule.** Any request for money, a code, a password or secrecy, from anyone, means verify and wait. No payment on the same call. | Covers fake institutions as well as fake relatives. |
| 4 | P4 | **A family safe word**, today, with the plan to move to rotating codes. | Zero cost and recommended by the FBI. Weak once spoken or relayed, so it is the starting point, not the end. |
| 5 | P5 | **Limits checkup.** Lower instant-payment limits; new-payee delays where offered; alerts copied to a second person; a trusted contact at each broker; credit freeze; carrier port-out PIN; savings kept behind slower rails. | Caps the loss no matter when the deception is found. The tools cannot do this from outside the bank, so it is a guided procedure. |
| 6 | P6 | **Golden-hour response.** Who to call, in what order, in the first hour and first day. | See S5. |
| 7 | P7 | **Pairing ritual and drills.** Pair at family gatherings; re-pair after a new phone; a short monthly practice check. | Checks only happen under stress if they are routine. |
| 8 | P8 | **Permission to be rude.** An agreed sentence: "I always call back. That's my rule." | Removes the social cost of stopping. |
| 9 | P9 | **Split custody.** The security key or the second approval for the savings account is held by a trusted person in another house. | A physical two-person rule with off-the-shelf parts. |
| 10 | P10 | **Give them less to work with.** Private friend lists, a generic voicemail greeting, unknown callers go to voicemail. | Reduces voice samples and harvested facts. |
| 11 | P11 | **After an incident:** no blame, a short debrief, rotate secrets, update the playbook. | Only 55% of victims tell their bank*. Shame delays the report. |
| 12 | P12 | **Business procedures** (later): call-back on payment changes outside the thread that requested them; two people on large transfers. | 91% of organizations say they do callbacks, and most were still hit*; the failure is skipping it. |

### 6.4 Hardware (off-the-shelf only)

| Rank | Id | What | Use | Rough cost |
|------|----|------|-----|-----------|
| 1 | H1 | **The phones people already have**, with passkeys and biometric unlock. | Runs S1–S7. | 0 |
| 2 | H2 | **Paper.** A wallet card with the rules; a one-time code grid for someone with no smartphone ("row C, column 4"); a fridge sheet; a recovery sheet. | The other person's app generates and tracks the grid. Makes the rules visible at the moment of a call. | ~0 |
| 3 | H3 | **NFC tags** with tap-unique output (NTAG 424 DNA class). | A tap opens the slow-down page, or proves a physical token is present. Opens a web link, so no native app is needed. | ~$1 |
| 4 | H4 | **FIDO2 security keys.** | Hardware-bound sign-in and recovery factor; split custody (P9). | $15–35 |
| 5 | H5 | **Display tokens and cards** that show a rotating code, programmable over NFC. | A rotating code for a person who will not use an app. One token per pair. | $21–45 |
| 6 | H6 | **A button**: Bluetooth button, smartwatch, or the sibling PebbleWatchButton project. | A physical slow-down trigger through a webhook. | ~$40 |
| 7 | H7 | **An old phone or tablet as a listener.** | Runs S10 on the kitchen counter. | 0 |
| 8 | H8 | **Landline call blockers** with allow-lists. | Recommended practice for landline users. No integration. UK pilots report about 99% of nuisance calls blocked*. | $30–100 |
| — | | Custom devices (a landline guard box, a dedicated pause button) | Out of scope by owner decision. | |

## 7. Overall order

One list across kinds. This is the order to publish, build or adopt.

1. **Procedures pack** (P1–P4, P8) as web pages and printables.
2. **ID app** (S1 with A1–A3, A8), including the paper code grid (H2).
3. **Slow-down button** (S2) with circle alerts.
4. **Side-channel check** (S3, A4).
5. **Circle approvals and waits** (S4, A7), with the disclosure panel (S6) arriving alongside the first feature that sends anything off the device.
6. **Limits checkup** (P5) as a guided flow.
7. **Golden-hour runbook** (S5, P6).
8. **Relationship-knowledge prompts** (A5) inside the ID app.
9. **Red-flag checker and shared-text review** (S7, A9).
10. **Off-the-shelf tokens**: NFC tags, security keys, display tokens, buttons (H3–H6).
11. **Guarded line** (S8), then the **call log monitor** (S9).
12. **Speakerphone listener** (S10, H7).
13. **Native apps** (S11).
14. **Liveness playbook** (A10) and **remote PAKE pairing** (A6), once reviewed.
15. **Business and institution tools** (S12, P12).
16. **In-call machine channels** (A11): research only until measured on real calls.
17. **Synthetic-media detection** (A12) and **duress** (A13): last, and only with evidence.

## 8. Using DBA, hashbin, cronly and SubEtha

What each sibling gives today is taken from its README and plans; "enhancement" marks work
needed in that repo.

| Sibling | Use here | Enhancements needed |
|---------|----------|---------------------|
| **DBA** (devicebasedauth.org) | Passwordless accounts for people who want the online features. Each app install is a device with its own key, visible and revocable by its owner. The gate engine already has approval requests, vetoes, and timeouts that settle as allow (a veto window) or deny, with `owner`, `dba-device`, `totp`, `webauthn` and `webhook` kinds. Sign-in to the other three sites. | (1) A **`circle` gate**: approvers are named people the owner chose, each on their own DBA account. This is the planned `group` gate (`todo/group_gate.md`) with a roster the owner maintains instead of a vendor group. (2) A **minimum-wait gate**: a delay that applies even when approved. (3) **Delayed weakening**: removing a gate or approver takes effect after a wait and notifies the others. (4) Provider links for Twilio and ElevenLabs alongside the existing model providers, so users bring their own accounts. |
| **SubEtha** (subetha.us) | The side channel for S3 and the circle alerts for S2, with escalation and acknowledgments. SubEtha can go live, then push, then SMS, then voice; this app uses only live and push (decided 2026-12-15). End-to-end encrypted topic keys. Edge transports for in-person pairing: animated QR, sound, Bluetooth. Twilio SMS and voice already integrated. | (1) **Two-way voice bridging** for the guarded line; today voice is outbound notification with keypad acknowledgment. (2) A **telephone-band audio profile** and real-call measurements for A11. (3) US SMS registration (10DLC) is still pending there; SMS alerts depend on it. |
| **cronly** (cronly.org) | Scheduled drills and reminders (P7, P5 reviews); check-in jobs ("no check-in from Dad in 3 days"); periodic call-log review (S9); end-of-wait actions for S2 and S4. Already triggers from SubEtha messages. | **One-shot, cancellable runs** ("do this once at time T unless cancelled"). The plan shows cron, manual and webhook triggers only; confirm and add. |
| **hashbin** (hashbin.org) | Publish every app build by content hash with the signed "built by this workflow from this commit" provenance statement, so anyone can check that the app they load is the public source. Versioned playbooks and printables. Encrypted evidence bundles for S5 with a fixed address to give a bank or the police. | None required. A small client-side encryption helper for evidence bundles would live in this repo. |
| **PebbleWatchButton** | A ready physical trigger for slow-down (H6). | A webhook target for the slow-down action. |

Rule for dependence: Phase 1 uses none of them at run time. Later phases use them through their
public APIs with DBA credentials, so anyone can run the same thing against their own accounts.

## 9. Domains

| Domain | Proposed use |
|--------|--------------|
| **p2pmfa.org** | The public home: procedures, printables, the open spec, docs, drills. The app itself on one fixed origin (for example `app.p2pmfa.org`), separate from the docs. Keys in a web app belong to the origin, so this address is chosen once and never moved. |
| **p2pmfa.net** | Infrastructure and untrusted content: relay endpoints, short check links, anything user-supplied, and a status page that still works when the main site is down. Keeps untrusted content off the app's origin. |
| **p2pmfa.com** | Paid hosted services if there are any (hosted guarded line, hosted alerts), on the siblings' prepaid model. Until then, a redirect to .org. |

Owning all three also denies them to impersonators of the project. Whether they are registered
is D4 in §12.

## 10. Phases

Phases are ordered, not dated. Each ends with something a family can use and a test that shows
it works.

**Phase 0: foundations.**
- Repo skeleton in the sibling style (`AGENTS.md`, `STATUS.md`, `spec/`, `frontend/`, `src/`, `docs/`, CI, file-size check).
- Threat model and scam scenario scripts (§11) as files.
- Procedures pack v1 (P1–P4, P8) and printables, published.
- Protocol spec v0 for A1–A3 with test vectors.
- Disclosure statement format and the CI check for it.
- Spikes: web key storage and persistence on iOS and Android; X25519 and word-code derivation in browsers; CPace on a maintained curve library.
- Exit: the procedures are live; the spec vectors pass in two independent implementations.

**Phase 1: ID app.**
- S1 with A1–A3, A8, trust levels, drill mode, paper code grid (H2).
- No account and no server calls after the app has loaded.
- Exit: two phones in airplane mode pair and verify both ways; the relay scenario fails when either person follows P2; five people over 65 complete a check in under 30 seconds after one walkthrough.

**Phase 2: slow down, circle, limits.**
- S2, S3, S4, S6; DBA accounts and the `circle` gate; SubEtha alerts; cronly timers.
- P5 limits checkup and S5 golden-hour runbook.
- Exit: in a staged call, the "victim" presses slow-down and a circle member is reached within two minutes; the victim cannot cancel a wait alone; "that's not me" warns both ends; removing an approver is delayed and announced.

**Phase 3: noticing.**
- Relationship-knowledge prompts (A5) in the ID app.
- S7 with A9, rules first; optional model with the user's choice of where it runs.
- Tokens H3–H6.
- Exit: every scenario script is flagged at or before the payment step, and a set of ordinary family conversations produces no alerts. Results published.

**Phase 4: guarded line and call log monitor.**
- S8 on the user's own Twilio account first, then S9, then S10.
- Legal review of announcement and consent per jurisdiction before any hosted version.
- Exit: a staged scam call through the guarded line is announced, transcribed, flagged and held, and the runbook starts from the transcript.

**Phase 5: native apps.** S11, Android first. Also the liveness playbook (A10), and remote PAKE pairing (A6) once it has been reviewed.

**Phase 6: beyond families.** S12, P12, institution pairing, a standards-track write-up of the protocol.

**Continuous.** Red-team each release against the scenario scripts, including consented voice-clone and relay attempts. Keep the liveness playbook current. Security review log in `docs/security/`. External audit before leaving beta.

## 11. Testing and measurement

- **Scenario scripts.** One per scam type in the research taxonomy (family emergency, new-number text, virtual kidnapping, fake bank, fake police, tech support, account takeover messaging contacts, relay, lost-phone recovery, coached victim). Each records where the tools expose the scam and the largest loss possible at that point. They run as automated tests where possible and as staged calls otherwise.
- **Usability.** Time to complete a check; success rate for first-time users over 70; false-alarm rate in drills.
- **Habit.** Share of pairs that ran a drill in the last 30 days; share of circles with the limits checkup done.
- **Claims.** No accuracy figure is published without the test set and method beside it.

Risks to resolve early:

| Risk | Plan |
|------|------|
| Browsers may evict a web app's keys (Safari limits storage for sites not added to the home screen), and web keys are not always hardware-backed. | Phase 0 spike. Require install to home screen; test passkey-derived secrets; make re-pairing easy; this may pull part of S11 forward. |
| No audited PAKE library. | Keep A6 out of the core. In-person pairing needs no PAKE. |
| The tool is used to control someone. | Principles 4 and 5; no covert mode exists in the code; abuse review before each release that adds oversight. |
| A missed scam or a false alarm harms trust or creates liability. | Principle 7; wording reviewed; no guarantees in copy; legal review before hosted services. |
| Platform owners ship the same features. | Interoperate and fill the gaps they leave: cross-platform, open, non-smartphone users, slow-down and limits. |
| Solo maintenance of security software. | Small audited core, written spec, test vectors, and seeking a second implementer (D1). |

## 12. Open decisions for the owner

| # | Decision | Proposal |
|---|----------|----------|
| D1 | Relationship to Signet (AGPL, Android beta, same core idea) | Write our own spec and MIT code; do not copy AGPL code; contact the maintainer about a shared or compatible code derivation so the two can verify each other. **Taken as proposed 2026-12-15.** |
| D2 | License | MIT, as in hashbin and dba-actions. |
| D3 | Money | The core is free and local. Metered services (SMS and voice alerts, hosted guarded line) at cost on the siblings' prepaid model. Decide before Phase 2. |
| D4 | Domains | Confirm p2pmfa.com, .org and .net are registered, and accept the split in §9. |
| D5 | Accounts in Phase 1 | None. A DBA account is needed only from Phase 2. |
| D6 | Duress signal (A13) | Defer until an abuse analysis is written. **Taken 2026-12-08:** covert variant rejected; no-software duress-phrase procedure published in P4 (`safe-word.html`); open-duress app code deferred pending Phase 1 user evidence (`docs/abuse-analysis-duress.md`). |
| D7 | First jurisdictions for the guarded line | Bring-your-own Twilio in the US first, always announced; hosted only after legal review. **Taken as proposed 2026-12-03.** |
| D8 | Audit | Budget an external review of the spec and core before leaving beta. |
| D9 | Sibling enhancements (§8) | Accept the list and open matching items in each sibling's plan when Phase 2 starts. |

## 13. Sources

Gathered 2026-12-02 by three research passes. The Signet repository and Google's fake-call
detection post were read directly a second time to confirm them. The FBI, UK Finance, FTC and
warning-trial documents were read in full; most other figures come from summaries of the cited
pages and should be rechecked before being quoted publicly.

Threats and interventions
- FBI IC3 2025 annual report: https://www.ic3.gov/AnnualReport/Reports/2025_IC3Report.pdf
- UK Finance fraud report 2026: https://www.ukfinance.org.uk/system/files/2026-06/UK%20Finance%20Fraud%20Report%202026.pdf
- FTC, imposter scams 2025: https://www.ftc.gov/news-events/news/press-releases/2026/06/ftc-data-show-people-reported-losing-3-point-5-billion-imposter-scams-2025
- FTC data spotlight on older adults (2025): https://www.ftc.gov/news-events/data-visualizations/data-spotlight/2025/08/false-alarm-real-scam-how-scammers-are-stealing-older-adults-life-savings
- Warning-screen trial (CeDEx 2023-08): https://www.nottingham.ac.uk/cedex/documents/papers/cedex-discussion-paper-2023-08.pdf
- Which?, the psychology of scams: https://www.which.co.uk/policy-and-insight/article/the-psychology-of-scams-aizJj8F0E4rY
- FBI PSA on virtual kidnapping and safe words (2025): https://www.ic3.gov/PSA/2025/PSA251205
- Real-time voice-clone vishing tests: https://www.nccgroup.com/research/voice-impersonation-and-deepfake-vishing-in-realtime/
- Human detection of voice clones: https://arxiv.org/abs/2410.03791
- Deepfake-Eval-2024: https://arxiv.org/abs/2503.02857

Prior art
- Signet: https://github.com/digital-grease/signet
- Android fake-call detection (2026-06-02): https://blog.google/security/android-fake-call-detection/
- Family shared-TOTP proposal and its listed weaknesses: https://shkspr.mobi/blog/2026/11/your-family-should-have-a-shared-two-factor-authentication-code/
- CPace draft: https://datatracker.ietf.org/doc/draft-irtf-cfrg-cpace/
- Socialist Millionaires' Protocol in OTR: https://www.cs.uwaterloo.ca/~iang/pubs/impauth.pdf
- Attack on spoken short authentication strings: https://spies.engr.tamu.edu/wiretapping-via-mimicry/
- Safety-number usability (SOUPS 2017): https://www.usenix.org/conference/soups2017/technical-sessions/presentation/vaziripour
- Secret-question weaknesses (Google, 2015): https://research.google/pubs/pub43783/
- Acquaintances guessing secret answers (Schechter et al., 2009): https://microsoft.com/en-us/research/?p=157087
- Questions generated from phone history (2013): https://cse.buffalo.edu/~wenyaoxu/courses/fall2017/Paper/ubicomp13_autobio.pdf
- Corporate callback use and payment fraud (AFP, 2026): https://www.financialprofessionals.org/training-resources/resources/articles/Details/the-2026-payments-fraud-outlook-lessons-from-real-world-fraud-scenarios
- AuthLoop and AuthentiCall: https://usenix.org/conference/usenixsecurity16/technical-sessions/presentation/reaves · https://www.usenix.org/conference/usenixsecurity17/technical-sessions/presentation/reaves
- GOTCHA video challenges: https://arxiv.org/abs/2210.06186
- PITCH audio challenges: https://arxiv.org/abs/2402.18085
- Caller-coached MFA bypass: https://www.okta.com/blog/threat-intelligence/phishing-kits-adapt-to-the-script-of-callers/
- Older adults and two-factor design: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6840946/

Platforms, friction and law
- iOS call audio (Apple developer forums): https://developer.apple.com/forums/thread/856047
- iOS message filtering: https://developer.apple.com/documentation/identitylookup/sms-and-mms-message-filtering
- Android call screening: https://developer.android.com/develop/connectivity/telecom/dialer-app/screen-calls
- Android audio capture rules: https://developer.android.com/media/platform/sharing-audio-input
- Google Play monitoring-app policy: https://support.google.com/googleplay/android-developer/answer/10065487
- Google Scam Detection: https://support.google.com/phoneapp/answer/15654065
- LLM scam-call detection study: https://arxiv.org/abs/2502.03964
- Apple Stolen Device Protection: https://support.apple.com/120340
- Monzo call status and added security: https://monzo.com/blog/2023/09/06/making-it-clear-when-were-on-a-call-with-you/ · https://monzo.com/help/account-security/addedsecurityfaqs
- UK payment-delay guidance (FCA FG24/6): https://www.fca.org.uk/publication/finalised-guidance/fg24-6.pdf
- FINRA trusted contact and holds: https://www.finra.org/rules-guidance/notices/26-02
- AI notetakers and wiretap law: https://news.bloomberglaw.com/ip-law/ai-notetaking-poses-wiretapping-discovery-and-ethical-pitfalls
- FTC order on unsupported AI-detection accuracy claims: https://www.crowell.com/en/insights/client-alerts/ftc-cracks-down-on-ai-models-ai-detection-claims
- Call-blocker pilots: https://www.nationaltradingstandards.uk/news/successful-project-blocks-over-100000-nuisance-calls
