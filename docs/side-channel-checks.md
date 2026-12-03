# Signed side-channel checks

Draft A4 uses independent signing keys inside the per-pair encrypted SubEtha mailbox.
See `spec/presence-v1.md` for the format, key offer and independent Python vectors.

Each person opens their pair’s signing setup, makes an offer and exchanges the public offer.
They use a known-number callback or meet in person, check existing rotating words, then compare
three signing words on both screens. Both must explicitly save. Saving retires the previous
online routes and disables local background registrations atomically. Remove old service
endpoints in SubEtha to stop rent, then verify both online directions again.

The online-alert screen can ask whether the other person just requested money, a code, a pickup
or something else. A practice is labelled. Use a verified sending route to ask or answer;
connect the receiving route and tap to poll, or separately enable background delivery.
Background notifications remain generic. No automatic polling or sending is added.

A transport receipt means stored by SubEtha. A signed yes means the pinned paired device
answered that exact question. Neither proves the person is free from coercion or that the
request is wise. A missing or expired answer means slow down. A signed not-me answer cannot
be replaced by a later yes for that question. No identity answer counts as a DBA approval or
shortens a service wait. Signed checks do not disclose request amounts, secrets, names or
free text. The most recent hundred local question/answer states can include the request kind.

Chromium exercises separate browser stores, key comparison, signed replies, durable not-me,
expiry and key replacement during verification. The worker shares the authenticated atomic
state transition; OS and phone delivery still need the background acceptance checklist.
The existing alert stop/restart/replay and provider receipt checks also apply.
