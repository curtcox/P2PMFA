# Disclosure panel and sharing controls

The offline panel at `#/disclosures` shows each feature's reviewed disclosure, its device
mode, a stop button and the latest 100 sharing requests on this device. It is accessible
before name setup; an enabled device unlock still guards it. Its text is bundled from
`disclosures/*.json` by `npm run disclosures:write`. CI checks that the bundle matches.

Local checks stay on the device. Optional [online alerts](online-alert-setup.md) use a
DBA device sign-in, private topic, trusted pair comparison and encrypted practice
verification. No provider request or frame load is made merely by opening the panel or setup screen. Background worker consent and stopping are described in [background alerts](background-alerts.md). The panel shows
whether online requests are allowed; an allowed mode is not proof of a connected tab, active
subscription or human reach. Cronly reminders and enforced waits have no setup here.
The generator allows the reviewed `circle-alerts` own-account mode and keeps local features
separate. It rejects unsupported online modes.

Problem reports ([problem-reports.md](problem-reports.md)) are outside these consent choices: nothing
is allowed in advance, and each report needs its own Send after the person has read it. A send is still
written to the journal first, and "Stop all app sharing" aborts one in progress.

## Stop behavior

`app/js/sharing.js` owns small stop and consent records in localStorage, separate from pair keys.
Missing, unreadable or invalid settings permit no remote sharing. Only the reviewed circle-alert and background-alert features can be granted own-account mode. Local features continue working
when sharing is stopped.

Stopping invalidates every remote choice, changes the consent revision and aborts active guarded
actions in this tab before writing storage. Other tabs react to the storage event; guarded
actions also recheck the revision after the journal write and before dispatch. Reloading
retains the stop. The online setup screen must show the disclosure again and obtain fresh
consent; it cannot resume all previous choices with one switch. A stale setup screen's
revision is rejected.

Only a stop writes the stop revision. Feature grants are stored separately and bound to
the revision the person reviewed. A concurrent grant that finishes after a stop cannot
overwrite the stop revision or revive an old choice; it fails the next check. Concurrent
grants may conservatively lose a choice, which requires that feature to be set up again.

If writing the stop fails, the tab remains stopped in memory and the panel tells the person
to close other tabs because the setting could not be saved. A browser cannot guarantee
instant cancellation in a suspended tab. Data already dispatched may have reached a service.
Aborting does not recall it. App loading, updates, user-opened websites, downloads, printing
and manual file sharing are outside this control. Stopping disclosure never removes a wait
or approval obligation enforced by a service.

Deleting everything in About first aborts guarded actions and removes saved consent, then
wipes IndexedDB. A random stop revision, with no personal data, remains so a grant from an
older setup screen cannot become valid after the wipe. Missing consent defaults to off.
A late action cannot recreate the journal after that revision change.

## Journal and migration

IndexedDB version 2 adds a `sharing` store without replacing the settings, pairs, check
history or grids from version 1. Version 3 adds the local [alert mailboxes](alert-mailboxes.md)
without replacing those records. New connections close on a version-change request. If an
old app tab holds the upgrade open, startup shows a close-other-tabs and reload step rather
than hanging on “Loading”. Do not clear site data to resolve that message.

Before a guarded action dispatches, it writes a request with time, feature, mode, outcome
and a snapshot of the reviewed disclosure. The snapshot describes the data category and
recipient; it contains no actual notes, pair names, destinations supplied by a user, account
identifiers, keys, messages, URLs with secrets or credentials. Keeping the snapshot prevents
a later disclosure edit from rewriting the meaning of an old request. Atomic transactions
bound the journal to 100 entries across concurrent tabs. Clearing it leaves local features
and data alone and cannot remove anything from another device or service.

An initial request or lost response is explicitly unconfirmed. A transport error or stop
does not establish that nothing arrived. Completion means the adapter finished its service
action, not that a person read the message. If the initial journal write fails, nothing is
dispatched. If the terminal write fails or a tab closes, the earlier request remains
unconfirmed. Journal failure never retries a transport. An empty list proves no absence of
sharing; the list may have been cleared or its old entries aged out.

## Contract for the first online feature

Implement these together in the feature's change:

1. Add reviewed endpoint declarations and supported modes to its disclosure. Extend the
   generator and panel to show its actual off, own-account or hosted state. Keep local mode
   distinct from remote consent. Include account and credential revocation in its setup.
2. Show the exact disclosure before consent and pass the displayed revision to `allow()`.
   Consent authorizes only the chosen feature and mode. Treat it separately from any account
   sign-in, provider authorization, circle approval or enforced wait.
3. Call `sharing.run(featureId, ({ signal }) => adapter(..., signal))` for each outgoing
   action. The adapter must begin synchronously, forward the signal to every transport and
   stop retries, timers, subscriptions, reconnections and escalation when aborted. Recheck
   consent for every later outgoing action. Do not access pair keys or opening keys unless
   the feature's reviewed design explicitly requires it. Never send an evidence opening key.
4. Validate the destination and payload in the adapter. The generic guard is not a host
   allowlist, payload validator, service receipt verifier or network firewall. A callback
   that bypasses the guard or ignores its signal defeats it and fails review.
5. Verify stop, reload, other-tab, suspended-tab and late-result behavior with the real
   integration. Suppress late UI results and automatic retries. Reconcile ambiguous outcomes
   through the service's idempotency/receipt mechanism before asking to try again.

Production enablement, real-phone checks, abuse review and any service-enforced waits remain
separate work. No production provider credential, account or paid action is configured by the repository.
