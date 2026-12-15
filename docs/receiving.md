# Check for new alerts

From a paired person's saved inbox choose **Connect my account to check for new alerts**.
The paired person's page also has **Check for new alerts from [name]**. This short page uses
an already verified receiving route. It cannot create a topic, change a reader, skip the
practice or enable background delivery. Without a verified route it offers quiet-day setup
and access to alerts already saved here.

## Connect, then separately check

1. Read the sharing details and agree on this page. Opening the page or choosing a saved
   route sends nothing.
2. Choose **Connect with my DBA device**. DBA keeps its keys
   and credentials on its own origin. The app verifies the saved pair, direction, route
   generation and practice before making a request.
3. The request covers every verified route saved here for the same account, each with only its
   own direction's permission, and a ten-cent monthly cap per permission group (see
   [online alert setup](online-alert-setup.md)). DBA reuses a saved approval for this app that
   already covers them, with the limits approved then; an approval that leaves out this route is
   refused. This page itself only reads. It asks for notification permission only on an inbox
   where background alerts are already on. A changed app-device approval can invalidate earlier background registrations;
   review those separately in full alert setup.
4. Connecting checks account identity and, where this account owns the topic, private policy.
   It does not read the topic inbox. Separately tap **Check for new alerts now** for one
   bounded inbox read. Provider reads cost credit. No automatic polling or retry follows.
5. Authenticated messages and replay protection commit together before a count is reported.
   Choose **Open the saved inbox**, then explicitly open an alert to read it. The check page
   displays no readable message contents and sends no acknowledgement.

An empty response, duplicate-only batch, failed request or missing item never proves nobody
sent an alert. Use another way to reach your person if needed. Repeated explicit reads
deduplicate saved messages. Wrong-key, reflected, expired or malformed envelopes do not
become readable alerts. Signed questions use the existing pinned signing key and state checks.

## Stop, failure and recovery

Leaving, hiding, locking, selecting another route, withdrawing consent or stopping sharing
disconnects the session. Navigation cancels at the route change, before
the next screen finishes loading. A disconnect before an inbox/replay claim commits neither
part of that message. Previously committed items in a partial batch remain saved; the error
therefore directs the person to the saved inbox. A later explicit check can read the remaining
messages while deduplicating earlier ones. No error silently retries.

Reloading requires consent and connection again. Stopped, removed, unverified and changed-key
routes cannot reconnect. Current saved alerts remain readable offline and after stop. Stop
does not recall provider delivery, end service charges or cancel a DBA wait or Cronly reminder.

## Validation and remaining work

Chromium checks cover consent/connect/check separation, subscribe-only DBA
approval, refusal of approvals that do not cover the route before provider requests, repeat-read
deduplication, failed reads, changed accounts/keys and navigation/hide/stop during decryption.
Storage checks cover partial-batch cancellation and safe explicit recovery. Existing callback
and full setup flows use the same guarded boundaries. The phone layout has no sideways scroll.

These tests use invented accounts, mock frame/provider traffic and real WebCrypto/IndexedDB.
The separate pinned [browser/service checkpoint](phase2-integration.md) also approves a real
subscribe-only device through DBA's immutable frame and local approval page. It checks the
exact topic and ten-cent cap, leaves the inbox unread until the separate check, and opens
the received callback offline. No frame messages, credentials or service receipts are invented
in that checkpoint; local routing and CSP/CORS adaptations are documented there.
No production account or deployment is configured here. Provider prerequisites, real-phone
delivery and Phase 2's two-minute human-reach exercise remain pending.
