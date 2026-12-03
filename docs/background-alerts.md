# DBA device sign-in and background browser alerts

This is an opt-in implementation, not a production rollout or a human-reach guarantee. The
SubEtha prerequisite is branch `codex/p2pmfa-device-topic-read`, commit `8e0a942`: a DBA
subscriber can read its own granted topic's policy, without listing or changing topics.
It is pinned by the local service checkpoint. Its production merge/deployment is pending.

## Device sign-in

In SubEtha, each person first links their own DBA account under Devices. Then, after reading
P2PMFA's online disclosure, choose **Sign in with my DBA device**. The pinned
`https://devicebasedauth.org/frame/v1.2/` opens only after that gesture. DBA's visible panel
and top-level approval show the app origin, exact topics, actions and monthly spending caps.
The app never receives a device credential, signing key or DPoP proof. Device secrets remain
in DBA's partitioned origin storage; where that storage is unavailable DBA reports session
storage. Approval is separate from circle membership and from approval of a risky request.

The sender asks only for `subetha:publish` and `subetha:subscribe` on the selected topic.
A background receiver asks for `subetha:subscribe` and `subetha:notify` on its own inboxes.
No session, admin, billing or secret-writing permission is requested. The default monthly cap
is one dollar per permission group, explicitly editable before approval, up to ten dollars.
Already verified inbox topics are included when reconnecting. The approval panel shows all
grants. A wider approval may still replace the DBA device key and revoke the old device. The
app reads the current device’s endpoints after sign-in, disables unmatched saved registrations
and asks the person to review them. Re-enable background registration for each affected route;
it never silently creates replacement endpoints or starts new rent.

Every app-side request still runs through its sharing guard, fixed SubEtha origin and bounded
HTTP/receipt checks. The frame signs the request. Keys and credentials are neither put into
P2PMFA's database nor handed to its service worker. Disconnecting a page does not revoke the
saved device: revoke it in DBA's dashboard or SubEtha's Devices screen when appropriate.
DBA approval may finish while its popup has hidden/locked P2PMFA; the app suppresses a late UI
result and disconnects it, and the saved DBA approval can be reused only after another explicit
sign-in. No notification permission or background connection follows from sign-in alone.

## Receiver-owned inboxes

Web Push requires an inbox owned by the receiving SubEtha account, which pays push delivery
and endpoint rent. Existing sender-owned, poll-only token routes continue to work. For a new
background route both people select **Use a receiver-owned inbox**, compare the exact topic
and account IDs on a trusted callback, and perform the existing encrypted practice exchange.
The receiver checks authoritative policy using its scoped DBA subscription grant. The sender
cannot inspect someone else's private policy and relies on that check, the trusted comparison
and the receiver's practice confirmation. A service can change policy between checks.

For `@receiver/p2pmfa_inbox`, the receiver sets the following in SubEtha before connecting:

```json
{
  "public_read": false,
  "public_publish": false,
  "allowed_publishers": ["acct_SENDERS_ACTUAL_ACCOUNT_ID"],
  "allowed_readers": ["acct_SENDERS_ACTUAL_ACCOUNT_ID"],
  "allow_transports": ["poll", "webpush"],
  "retention_s": 600,
  "max_cost_per_message_micros": 10000
}
```

The extra reader is the sender, so it can independently read back its own receipt. The
receiver always reads its own topic. No group key is created. Each pair/direction has its own
binding and encrypted envelope. This topology uses a fixed `all` route with only poll and
Web Push; plaintext, actions, links and attachments remain forbidden. The app does not create
or modify topic policy and does not turn on SMS, email, voice or a Cronly reminder.

## Background permission and price

After a practice is verified on the receiving device, read the separate background disclosure
and agree. **Check background alert price** asks for browser notification permission, gets
SubEtha's VAPID public key, and creates/reuses this browser's push subscription. The browser's
push service receives its normal subscription metadata. Its public/authentication subscription
data and delivery address go to SubEtha through the DBA frame. No pair or DBA key goes there.
A dry run quotes delivery price and daily endpoint rent without creating a provider endpoint.
The app refuses prices over one cent per delivery or per day of endpoint rent.

Only **I agree to this price: enable background alerts** registers the endpoint. POST metadata
and a separate device-owned endpoint listing must confirm its identity, topic subscription,
kind, device owner and the reviewed price before the local receiver is enabled. Lost replies,
readback failure, changed consent or an aborted tab leave registration unconfirmed and local
background processing disabled. An explicit retry may reuse the same browser address;
registration is never retried automatically. Check unconfirmed endpoints in SubEtha.

## Worker and lock behavior

IndexedDB version 4 adds `alertPush` without replacing existing data. It stores only local
consent/binding/endpoint metadata. The service worker holds no provider credential and makes
no provider calls when a push arrives. It matches the saved receiver-owned topic to a verified,
current pair, direction, epoch and stop revision. It decrypts with the stored non-extractable
pair key, then commits ciphertext and replay protection atomically with strict durability.
Malformed, wrong-key, reflected, expired, replayed, stopped, closed or stale-epoch pushes do
not become positive notifications. Full storage and a backwards clock fail closed.

Only after that commit does it ask the browser to show **Open P2PMFA**. The body says only to
open the app to check a new alert. Names, message text, codes and topic names never enter the
notification preview. The existing app unlock applies when the person opens the app. The
notification click now opens that person's [saved inbox](saved-inbox.md), with an explicit
Open action before decrypting a message and no automatic account connection. The
screen lock is not encryption of pair keys: choosing background alerts explicitly permits
local cryptography while the screen/page is closed. A notification is not an approval, an A4
identity result, or proof anyone saw it. A notification display failure still leaves the
current authenticated inbox readable; it does not retry or replay the alert.

## Stop and removal

Stopping app sharing changes the foreground consent revision, disables worker processing in
strict local storage, closes app notifications and asks the browser to unsubscribe. Other
tabs and the worker receive the stop. A stop racing a notification also closes a late display
result. Pair deletion/key refresh disable the affected push bindings atomically with mailbox
retirement. Late delivery cannot recreate a binding. Saved current inbox entries remain
readable locally after stop, without signing in.

Local stop is immediate for new guarded actions. A suspended browser, a failed unsubscribe
or an already dispatched push cannot be recalled instantly. **Local off is not provider
cancellation.** Endpoint rent can remain until the provider endpoint is deleted. While signed
in on the verified receiving route, **Turn off background alerts and remove the service
endpoint** first disables/unsubscribes locally, then DELETEs the endpoint and independently
checks the device listing. A lost/error reply remains unconfirmed. Remove unconfirmed or
retired endpoints in SubEtha; revoking the DBA device also removes its owned endpoints under
SubEtha's revocation policy. None of these operations cancels a DBA wait or approval duty.

## Validation limits

The real local checkpoint uses actual DBA issuance, DPoP and SubEtha verification. It checks
scoped policy access, encrypted receiver-owned publishing, quote-without-creation, endpoint
idempotency, cross-device isolation and confirmed removal. The endpoint is deleted before
publishing; no external push service is contacted. Other service gate tests remain unchanged.

Chromium browser tests use a mock approval frame/provider for UI permission and failure cases.
CDP delivers an event to the actual service worker with the P2PMFA page closed. Real WebCrypto,
IndexedDB, replay and stop logic run. This local headless runtime denies native OS notification
display, so only that API is stubbed to inspect generic text and late-close behavior. These tests
do not prove actual push-vendor delivery, native notifications, DBA's live popup, or iOS/Android
background wake. iOS Web Push requires a home-screen installation. Production deployment,
real-device permission/revocation/lock tests and the staged two-minute call exercise remain.
