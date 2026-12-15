# Ask a paired person to call back

From **Slow down**, choose **Ask [name] to call back**. The same link is on the paired
person's page. Opening either page sends nothing. Use a number you already have for urgent
help; this optional browser alert cannot guarantee a callback or pause a payment.

## Prepare together first

Complete [online alert setup](online-alert-setup.md) and its encrypted practice with this
person on a quiet day. The short callback page lists only verified sending routes for the
current pair key and sharing revision. It cannot create a route, skip the practice, change
topics or add readers. With no ready route it offers the setup link and a trusted callback.

## Request a callback

1. Hang up or step away from the message. Open the callback page for the trusted person.
2. Read the sharing details and agree separately on this page. Choose a saved route if
   there is more than one. No account reconnects automatically.
3. Choose **Connect with my DBA device**. DBA keeps the credential and device key on its own origin. This
   page requests ten-cent monthly caps per permission group; provider reads and requests
   still cost credit. It asks for all your verified
   routes saved here for the same account (see [online alert setup](online-alert-setup.md)). A saved
   approval that already covers them, such as the one from full setup, is reused with the limit approved then. A changed device approval can require background registration review
   in the full alert setup. Connecting does not send a callback request.
4. Separately choose **Ask [name] to call me back**. The app sends the fixed, encrypted S2
   callback request. The receiving person opens it through their already configured inbox
   or separately enabled browser background delivery. No text, voice call or escalation is
   requested. A service receipt confirms stored bytes, not decryption or a human read.
5. If a reply is lost, use **Check the saved request receipt** after reconnecting. This is
   read-only. Missing storage remains unconfirmed; never assume nothing arrived. Call
   another way rather than relying on repeated alerts.

The short page uses the same provider account, private-topic policy, exact receipt and
durable outbox checks as full alert setup. Ordinary callbacks share one durable intent per
route for ten minutes. Repeated taps and concurrent tabs cannot publish that callback twice.
The send button stays unavailable while a current or uncertain callback exists. A confirmed
expired callback permits a new explicit request; an uncertain expired send still blocks one.
Practice and signed-message receipts cannot be substituted by the callback recovery action.

## Stop and offline behavior

Starting navigation, hiding, locking or stopping sharing disconnects the page, aborts pending
work. Navigation disconnects immediately, even while the next screen
waits for local storage before appearing. Returning requires a fresh connection and a separate send. Selecting a
different route or withdrawing consent disconnects the previous session. Stop cannot recall
a request already accepted, change a DBA wait or cancel an independent Cronly reminder.

The earlier request state and any verified receipt remain visible locally after reload,
including offline. No receipt is automatically polled or retried. Pair/key changes and
sharing stops retire old routes, so a stale screen cannot send through them.

## Evidence and remaining work

Chromium checks cover separate consent/connect/send actions, scoped DBA sign-in,
decrypting the actual callback, a lost successful reply across reload, two-tab publication,
cross-tab stop, policy/key changes, immediate navigation cleanup, hidden-page cleanup and offline receipt access. Storage
checks separately cover concurrent reservations, interrupted encryption, failed commits,
expiry and uncertain outcomes. Phone layout has no horizontal overflow.

The pinned five-Worker [browser checkpoint](phase2-integration.md) now joins the short flow
to real local SubEtha storage: two tabs dispatch once, a lost success recovers by readback
after reload, and the paired store saves an unread callback. Explicit offline opening and
dismissal send nothing, and a later service read cannot restore the dismissed message.
The callback never satisfies a pending DBA approval.

The tests use no production account. Real browser push delivery,
family practice and Phase 2's two-minute human-reach exercise remain acceptance work.
