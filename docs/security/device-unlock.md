# Local device unlock

Optional A8 screen protection, enabled from About → Device unlock. The browser uses a
platform WebAuthn credential and requires user verification (fingerprint, face or device PIN).
It is off by default; unsupported devices continue to work. No protocol derivation changes.

The app stores a credential ID and ES256 public key locally. It requests no attestation.
Enrollment tests a signed assertion before saving the setting; disabling also requires a
fresh assertion. Assertions are checked using WebCrypto against a fresh 32-byte challenge,
the exact origin, hostname RP hash, credential ID, UP and UV flags, and the signature over
authenticator data and the client-data hash. Cross-origin ceremonies are rejected. DER
signature conversion is formatting only; cryptography is performed by WebCrypto.
Reference: [WebAuthn verification procedure](https://www.w3.org/TR/webauthn-3/#sctn-verifying-assertion).

All routes require unlocking, including pairing, grid printing, settings and deletion. The
unlocked state lives only in memory. Reload, hiding the page, pagehide and restored history
pages lock again. A lock cancels pending authentication, clears the rendered screen, stops
registered screen resources, and blocks late async mounts. Cancelling or failing the prompt
never grants access. There is no fallback button that skips authentication. A person who
loses device unlock must clear this site's data and pair again in person.

This is a UI gate. Pair and grid keys remain non-extractable browser CryptoKeys, usable by
same-origin script. The gate does not encrypt storage, prevent browser-profile compromise,
protect against hostile app updates/extensions, or prove keys are hardware-bound. WebAuthn
counter tracking is not used for clone detection. A device/passkey provider may sync the
unlock credential under its own settings; the app does not receive biometrics or send
credential data to a server. Someone with the device PIN may be able to unlock the app.
The app does not claim protection against coercion or a compromised operating system.

Automated evidence: `app/js/device-unlock.test.js` uses genuine WebCrypto signatures and
rejects incorrect challenge, origin, RP hash, credential, signature and missing UP/UV.
`tests/e2e/unlock.spec.js` uses a Chromium virtual platform authenticator with the network
off; checks enrollment, cancellation, direct-route blocking, reload, page hiding, late mounts
and disabling. Unsupported-browser behavior is also tested. Real iOS/Android biometric
prompts, platform cancellation, passkey sync and offline behavior remain owner checks in
[`../owner-checks.md`](../owner-checks.md). This is not an external security audit.
