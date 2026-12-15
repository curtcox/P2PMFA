# Signed side-channel checks

Draft A4 uses independent signing keys inside the per-pair encrypted SubEtha mailbox.
See `spec/presence-v1.md` for the format, key offer and independent Python vectors.

Each person opens their pair’s signing setup, makes an offer and exchanges the public offer.
They use a known-number callback or meet in person, check existing rotating words, then compare
three signing words on both screens. Both must explicitly save. Saving retires the previous
online routes and disables local background registrations atomically. Remove old service
endpoints in SubEtha to stop rent, then verify both online directions again.

Choose **Ask or answer a signed check with [name]** on the pair page. Opened signed alerts
in the saved inbox also link to this short page. It reads saved questions, answers and service
receipts locally, including offline and after sharing stops. Without signing keys it offers
the trusted setup above; without a verified sending route it offers local reading and alert
setup. Opening the page makes no provider request.

Expand **Connect my account to ask or answer**, review the disclosure and agree separately.
Connect your own DBA device. Only an existing verified sending route is accepted. A new DBA approval lists
every verified route saved here for the same account (see [online alert setup](online-alert-setup.md))
and caps each permission group at ten cents per month. A saved approval that already covers them
is reused with the limits approved then; one that leaves out this route is refused. Connecting sends no signed message.
Leaving, hiding, locking or stopping sharing disconnects the page.

Choose whether the request concerns money, a code, a pickup or something else, then explicitly
ask. Practice starts selected and is labelled on each saved question or answer. Pending
questions share one durable intent across tabs. Incoming questions offer **Yes, I just asked
for this** and **That was not me**. A Yes can still be corrected to not-me even if its send is
uncertain; the negative answer has its own durable intent and receipt.

An uncertain message offers **Check this message’s saved receipt** after reconnecting to its
original sending route. This action only reads back the exact saved publication; it never
resends a question or answer. A cancelled or unconfirmed send remains labelled separately
from the chosen local answer. Signing, navigation, hidden-page and stop fences prevent late
results from reappearing. The full online-alert screen keeps the same controls.

To receive new questions or answers, use **Connect to check for new questions and answers**
and explicitly connect and check on the [receiving page](receiving.md), then return here.
Optional background delivery remains separate and notifications remain generic. Local state
refreshes and expiry checks make no provider requests. No automatic polling or sending is added.

A transport receipt means stored by SubEtha. A signed yes means the pinned paired device
answered that exact question. Neither proves the person is free from coercion or that the
request is wise. A missing or expired answer means slow down. A signed not-me answer cannot
be replaced by a later yes for that question. No identity answer counts as a DBA approval or
shortens a service wait. Signed checks do not disclose request amounts, secrets, names or
free text. The most recent hundred local question/answer states can include the request kind.

Chromium exercises separate browser stores, key comparison, signed replies, durable not-me,
expiry and key replacement during verification. Short-page checks also cover consent,
scoped DBA connection, lost replies and exact read-only recovery, offline saved
answers/receipts, uncertain Yes corrections, concurrent tabs, navigation/hide/stop during
signing, late dispatch replies, policy/key changes, missing routes and mobile layout.
The worker shares the authenticated atomic
state transition; OS and phone delivery still need the background acceptance checklist.
The existing alert stop/restart/replay and provider receipt checks also apply.

The [joined browser/service checkpoint](phase2-integration.md) runs these visible flows in
two independent Chromium stores against pinned local Workers. Both routes are practised,
then a signed question receives a Yes and a not-me correction. Both real answer success
replies are deliberately lost. Reload and separately consented read-only receipt checks
confirm each exact saved message without publishing again or undoing not-me. Repeated real
inbox reads deduplicate; both local warnings survive offline reload. The real DBA action
stays pending after identity replies. This uses locally approved DBA devices and adapted loopback
routing, not a live browser DBA approval, production delivery or proof a person was reached.
