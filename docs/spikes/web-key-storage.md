# Spike: web key storage and persistence

Question (master plan §10 Phase 0, §11 risks): can an installable web app keep pair secrets
safely and durably on iOS and Android?

## What the app does

- Pair secrets are WebCrypto `CryptoKey`s with `extractable: false` (HKDF for the pair secret,
  HMAC for direction and grid keys), stored in IndexedDB by structured clone. Script on the
  page can *use* them but cannot read their bytes.
- On start the app calls `navigator.storage.persist()`. The About screen tells the person
  whether the browser agreed, and recommends adding the app to the home screen if not.
- Recovery is re-pairing in person, so eviction costs a meeting, not an account.

## Results so far

| Engine | X25519 | Non-extractable keys in IndexedDB | Offline after load | How tested |
|--------|--------|------------------------------------|--------------------|------------|
| Chromium (Playwright 1.57) | yes | yes | yes (offline reload via service worker) | `tests/e2e/` |
| WebKit (Playwright 1.57, macOS build) | yes | **no: the page process crashes when a CryptoKey is written to IndexedDB** | not reached | probe, 2026-12-02 |
| WebKit (Playwright 1.57, Linux build, iPhone 13 profile) | yes | yes | all steps with the network off (Playwright cannot reload WebKit offline) | `tests/e2e/` in CI, 2026-12-02 |
| Node 22 WebCrypto | yes | n/a | n/a | `app/js/core/protocol.test.js` |

The macOS WebKit crash is in Playwright's WebKit build, which lacks the system keychain Safari
uses to wrap stored CryptoKeys. It is a reminder that stored keys depend on the platform: if a
real Safari ever fails the same way, the fallback is to wrap the pair secret with a
passkey-derived (WebAuthn PRF) key and store only ciphertext.

## Not yet known (needs real devices; owner)

| Question | How to answer |
|----------|---------------|
| Does iOS Safari evict IndexedDB for a home-screen app after weeks unused? | Install on an iPhone, pair, leave unused 8+ weeks, check. Safari's 7-day script-storage cap applies to sites *not* added to the home screen. |
| Is `persist()` granted on Android Chrome for an installed app? | Install, read the About screen. |
| Are keys hardware-backed? | No for WebCrypto in any current browser: they are software keys protected by the browser profile. Hardware binding needs WebAuthn PRF (passkey-derived secret) or native apps (S11). |
| Passkey PRF as a wrapping key | Test `prf` extension on iOS 18+/Android with a platform authenticator; would let the pair secret be wrapped by a hardware-held key. |
| Minimum versions | X25519 in WebCrypto: Safari 17, Chrome 133, Firefox 130. The app checks at pairing time and asks older browsers to update. |

Decision so far: ship Phase 1 on software keys with persistence requested and easy re-pairing;
revisit after the device results, which may pull part of S11 forward.


### Browser harness boundaries (2026-12-04)

CI run 94 exposed WebKit service-worker requests bypassing Playwright `context.route`:
its invented SubEtha token received a real 401 rather than the fixture response. Network
fixtures now use `tests/e2e/provider-route.js`. Chromium retains native route interception;
WebKit receives the same fixture statuses, headers and bytes through a page binding, with
abort propagation and late-result rejection. The dedicated harness check first waits for
a controlling service worker and verifies response delivery and cancellation. WebKit CORS
is not measured by this simulated transport. Real-service browser checks use Chromium.

Playwright WebKit also rejects navigation while its offline switch is set. Its reload
helper snapshots only already-cached responses, blocks every cache miss, replays those
bytes for the reload and restores offline mode. Chromium still proves native service-worker
offline reloads. Hash-only navigation uses the app's links. Neither workaround proves a
real Safari offline boot; the owner-run phone checks remain required.
