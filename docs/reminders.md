# Optional Cronly practice reminders

Open **Optional practice reminders** from the home screen, the slow-down screen or the
disclosure panel (`#/reminders`). Nothing is sent when that page opens. This first reminder
flow sends a clearly labelled encrypted callback practice to a person you already paired
with. Arrange it together first. It does not implement urgent escalation, periodic reminders,
bank controls, an approval or a DBA wait. A scheduled/queued run is not delivery or a human read.

## Set up on a quiet day

1. Set up a private SubEtha sending route with your paired person. Complete its encrypted
   practice and human confirmation in the app. The reminders page lists verified sending
   routes only. The other person receives the reminder through that route's existing inbox
   and, if separately enabled, browser background alerts.
2. Link your DBA account to your Cronly account and fund the services as needed. In Cronly,
   create a dedicated action and job with the same name, normally `p2pmfa-reminder`. Expand
   **Settings to enter in Cronly** in the app for the exact definitions. The job must be
   enabled, have no cron schedule, no retries, skip overlap/missed runs, use UTC, and have a
   monthly execution budget of at most one cent. The action must POST JSON to
   `https://subetha.us/`, use `{{dba.subetha.us}}` only in Authorization and
   `{{input.subetha_message}}` as its body, refuse redirects and accept only HTTP 200.
3. In Cronly's job access controls, enroll that job with DBA for only `subetha:publish` on
   the selected private topic. Review and approve this separately in DBA. Keep its lifetime
   and spend limit narrow. A grant that expires before the reminder can make the run fail.
   The app neither creates definitions nor gives the job its publishing credential.
4. Read the reminder disclosure and agree. **Sign in with DBA and check this Cronly job**
   requests account-summary permission, read permission for that exact job/action and run
   permission for that exact job. Each permission group has a ten-cent monthly cap; no
   session, definition-change, secret or wildcard permission is requested. DBA holds the
   credential and private key. Cronly deliberately does not permit browser API-token CORS.
5. Choose the person and a time at least half a minute ahead, within thirty days. The time
   field uses this device's local timezone; the stored request uses an explicit UTC instant.
   Prepare and inspect the price, then separately confirm scheduling. Preparation and price
   checks do not schedule a run. Scheduling, execution and cancellation quotes are each
   capped at one cent; setup/status reads and DBA/SubEtha fees are separate.

The app inspects the actual saved job/action and independently computes the pinned service's
definition fingerprint (recursively sorted JSON, SHA-256, base64url). The quote must match
those inspected bytes. Scheduling sends that same fingerprint, exact execution limit and
random idempotency key; Cronly refuses definition or execution-price changes. A later
definition change also prevents the queued one-shot from running the new action.

DBA's frame stores one device credential per app origin. Signing in for Cronly can replace
the earlier SubEtha/HashBin permission. The app disables its local background registrations
and disconnects foreground alert sessions before this sign-in. Reconnect receiving routes
afterwards; remove old service endpoints in SubEtha to stop their rent. Reminder execution
uses the job's separate Cronly-held publishing credential, not this app's signing connection.

## What is saved and sent

The app encrypts a fixed S2 **practice** callback alert with the selected pair's current key.
Its created time is the intended reminder time and its expiry is ten minutes later. The
publication explicitly allows browser transports and excludes text/calls. The topic, time,
expiry, random identifiers and exact ciphertext enter Cronly's one-shot input; pair names,
keys, readable message contents and notes do not. Cronly substitutes that input once into the
reviewed JSON action; it does not need the decryption key. The recipient uses the existing
authenticated inbox/replay checks. A late or premature delivery may fail the expiry/clock check.

The durable local ledger uses a strict transaction in database v5's existing settings store,
alongside reads of pairs and channels. It saves the exact request, account/job, route
generation, pair epoch, quote and receipt. At most fifty records are retained; unresolved or
active attempts are never evicted. Pair deletion, key refresh and route/consent changes prevent
old prepared work from dispatching. An atomic claim marks an intent unconfirmed before the
network request; concurrent tabs cannot schedule it twice. Clock rollback, failed commits,
wipes and superseded results fail closed. This adds no database migration or background timer.

## Lost replies, stops and cancellation

An attempted schedule is never automatically repeated. After a lost scheduling reply,
reopen the page, agree again and sign in to the saved account/job. **Check this saved reminder**
uses the original request and idempotency key with a non-mutating keyed dry run, then reads the
stored receipt. If a receipt is already known, status reads match its original definition,
price and time. Missing records remain unconfirmed. A replacement/expired DBA credential may
no longer have the same idempotency namespace: leave an unknown result unconfirmed and inspect
the job's one-shots in Cronly; do not re-arm it. A known receipt can be checked/cancelled using
fresh permission for the same account and job even after the original pair was removed.
The ledger separately retains the last verified service state and run id through reloads,
failed requests and unknown results. Once dispatch starts, a later receipt cannot substitute
the run, return to scheduled/cancelled or change a terminal outcome. Older saved ledgers
retain their known progress on their next check without a database migration. Contradictory
receipts leave the current check unconfirmed and do not erase the prior verified progress.

**Stop all app sharing** aborts app requests and prevents old prepared work from being sent.
It cannot cancel an already accepted service reminder. No stop makes a silent cancellation
request. To cancel, first find its receipt, **Check cancellation price**, then separately
confirm within one minute. Cancellation is marked unconfirmed before DELETE. Both DELETE and
independent readback must match the original receipt and say cancelled; dispatch may already
have won. A lost cancellation reply is resolved by the saved-status action. No reminder action
starts, shortens, extends or cancels a DBA wait.

## Verification and remaining work

The read-only storage-receipt boundary (`reminder-receipts.js`) can also check the exact saved
message through a separately connected, verified SubEtha sending route. It reconstructs the
original deterministic identity and matches ciphertext, times, topic and browser-only route.
It performs account and bounded inbox GETs only. Its independent local claim fences late
results, pair/route changes, failed writes, session disconnects and sharing stops. Missing
messages remain unconfirmed; a later missing read never erases an earlier confirmed storage
receipt. This fact is separate from Cronly progress, decryption and human acknowledgement.
From a saved reminder, **Check this reminder’s SubEtha receipt** opens its paired alert page.
Choose its saved sending route and connect your SubEtha account there. Under **Check a
scheduled practice**, read the reminder sharing details, agree separately, then tap **Check
this reminder in SubEtha**. Opening either page sends nothing. This check never contacts
Cronly, publishes, schedules or cancels. Reconnecting with DBA can change this app’s device
permission; review background registrations as described above. The earlier Cronly connection
does not carry over to this SubEtha page. Both screens show the saved storage fact offline,
and retain it when a later read is missing. Ten-minute topic retention can make a real stored
message impossible to confirm later. Use a trusted callback to confirm human reach.

Unit checks cover dedicated definitions, scope, both quotes, charge bounds and receipt
substitution. Chromium covers consent, encrypted content, schedule/readback, lost replies
across reload, cancellation review, changed jobs/accounts/pairs, concurrent claims, failed
writes, late-result fencing, cross-tab stops and clock rollback. It also checks persistent
dispatch/run identity across inconclusive results and reloads. The four pinned local
Workers additionally verify the actual normalized definitions/fingerprint, scoped DBA
permissions, encrypted JSON template, keyed recovery, real alarm/queue and paired inbox
receipt. There is no production account or real-device acceptance in these tests.

Cronly one-shots and the other service prerequisites still need their production merges and
deployments. This app change is not deployed. Phone/background delivery, real family practice
and Phase 2's two-minute human-reach exercise remain owner acceptance work.
