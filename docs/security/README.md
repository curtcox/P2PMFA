# Security review log

One entry per review, newest first: date, scope, reviewer, findings, and what changed.

| Date | Scope | Reviewer | Findings |
|------|-------|----------|----------|
| 2026-12-02 | Local encrypted response-note files | Internal implementation review | [Format and limits](../../spec/evidence-v1.md): fresh random AES-256-GCM key/IV per export, authenticated format label, separate key file, no pair-key access or network calls. Python/WebCrypto interoperability and rejection tests; offline recipient browser tests cover wrong keys, tampering, oversize files, literal text rendering, file changes during decryption and leaving during encryption. External review and hashbin publishing remain. |
| 2026-12-02 | Screen resource cleanup | Internal regression review | Register rotating-word timer cleanup after mounting, so it runs until the next screen. Abort QR scanners on leaving; late camera grants and setup failures stop every track. Unit and browser regressions cover the failure cases. |
| 2026-12-02 | Deployed local safety release | Internal automated acceptance | [Release record](2026-12-02-release.md): device unlock, limits and response guides; unit/e2e and Linux CI green; both homepage 404s fixed; 20 production checks pass. Real phones, participants and independent review remain. |
| 2026-12-02 | Optional local device unlock | Internal implementation review | WebAuthn ES256 assertions verified with WebCrypto: fresh challenge, exact origin/RP/credential, user presence and verification. Invalid signatures/bindings fail closed. Reload, page hiding and direct routes lock; late mounts are suppressed. 37 unit tests and 9 Chromium e2e tests pass. Real-device and independent review pending; see `device-unlock.md`. |
| 2026-12-02 | Protocol v0 draft and Phase 1 app | (internal, author) | Initial version. Requests external review of the commitment, challenge length and confirmation length (spec §8). |
