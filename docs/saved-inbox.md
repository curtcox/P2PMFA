# Saved alerts on this device

Choose **Read saved alerts on this device** on the home screen, or **Read saved alerts from
[name]** on a paired person's page. The home link shows the number of unread saved items.
A background notification opens that person's saved inbox. The existing device unlock gate
still applies. Opening these pages never reconnects an account or contacts a provider.

## Open and dismiss

The list initially shows local receipt times, paired names and unread marks. It does not
decrypt messages. Choose **Open this saved alert** to authenticate and read one item. Only
then is that item's local read mark saved. A read mark means an open action completed here;
it does not prove a person read, understood or acted on it. No acknowledgement is sent.

A callback asks you to use contact details you already had and to check risky requests.
Practice messages are prominently labelled **PRACTICE** before any further action. Signed
questions and answers point to the existing signed-check list, with **That was not me**
shown as a slow-down warning. The short inbox never offers a bare approval button, treats a
missing answer as a pass or grants a DBA approval.

**Close this alert** clears its opened text. **Dismiss from this device** removes its saved
ciphertext but keeps replay protection until expiry. Old copies cannot be received again
while that protection remains. Dismissal sends nothing and does not cancel service delivery,
notification subscriptions, a wait or a reminder. Provider retention follows its own policy.

## Offline, expiry and leaving

Current saved items remain accessible offline and after sharing stops. Pair deletion and key
refresh remove old bindings; those alerts cannot be reopened. Receipt summaries contain no
ciphertext, topic, credential or key. The inbox authenticates again on every explicit open.
Failed read-mark writes, changed items, cancelled actions and expired messages suppress the
opened result.

The page refreshes local metadata every three seconds and removes expired opened content
with a local timer. Neither makes provider requests. Hiding the page or navigating away
immediately clears opened text and cancels pending decryption before the next screen loads.
Reopening the page requires another explicit Open action. No plaintext is saved by this UI.

Only messages already committed to this device appear here. An empty list does not prove
nobody sent an alert. To check for new messages, use **Connect my account to check for new
alerts** on a person's inbox and explicitly reconnect on the [short receiving page](receiving.md). Browser background
delivery remains separately enabled and subject to network, device and provider limitations.

## Validation and remaining work

Chromium checks cover offline opening after stop, unread counts, practice labels, dismissal
with retained replay protection, expiry, hidden-page clearing, navigation during decryption,
signed not-me warnings and notification routing through the device unlock gate. The local
access checks separately cover read-mark write failures, aborts, pair deletion and key refresh.
The phone layout has no horizontal overflow. Notification-click routing is exercised through
the actual worker handler with a stubbed browser window opener; this does not prove OS or
push-vendor delivery.

This is not deployed. Real phones and Phase 2's two-minute human-reach exercise remain pending.
