# Requests from the Fragment Kit: checks and signed links (tasks FK1–FK2)

Requested 2026-12-06 by the Fragment Kit (`Tools-for-pages-with-state-in-URL-fragments`:
`todo/p2pmfa_notjustme_plan.md`, asks P-1 and P-2; contract draft in its `docs/contracts.md`,
"Services, Slice C"). **FK1 and FK2 are built and locally tested** (see TASKS.md); neither is deployed. FK2 has no opener reply: COOP `same-origin` severs the opener, so the token returns by Copy and paste only.

## Why

Kit apps (Pages Online, R, Python Online, …) share documents by link. A link opens a document
named by its CID, or carried in the fragment. Someone who receives a link should be able to ask
P2PMFA "did the person I think sent this really send it?". A sender should be able to attach a
proof for one paired recipient. The kit never holds pair keys and never verifies anything: it
only opens app.p2pmfa.org from the user's click, carrying a CID or a token, and P2PMFA shows
the result on its own screen. Kit decisions accepted 2026-12-06: N4 (the token comes back to
the opener by `postMessage`, with paste as fallback) and N5 (the token rides in the fragment
after the document part, `#<CID>~P2PMFA-LINK1.<token>`; kits write it only after every kit app
can read it).

## FK1 (P-1): inbound `#/check`

`https://app.p2pmfa.org/#/check?cid=<CID>` (or `#/check` alone) opens the request-bound check
(A3) with the request kind "a shared link or document" and the CID bound into the challenge.
The user chooses the pair; the link names no person. Keep the threat-model rule: the tools never
send a link that asks for a code, and arriving from a link never asks for one either. Treat the
CID as untrusted input (strict CID grammar, bounded). Disclosure statement: nothing leaves the
device.

FK1 uses the separate [shared-document spoken profile](../spec/link-check-v1.md): the existing
v0 challenge and direction keys, with a domain-separated WebCrypto HMAC response over the
full CID. An ordinary v0 answer cannot silently substitute for document confirmation.
Both parties must use this profile; the responder takes the CID from their own document.
Spec, independent Python/WebCrypto vectors, strict input parsing and offline browser checks
are included. No new cryptographic primitive or service is introduced.

## FK2 (P-2): signed links

- `spec/link-v1.md` with vectors (WebCrypto and the Python reference): a `P2PMFA-LINK1.` token,
  base64url, at most 1,024 characters after the prefix. It is a presence-v1 style envelope for one
  pair and direction (sender to recipient) whose signed content binds the CID, an issue time and
  an expiry (default 30 days). Fixed size, so it does not reveal anything about the document.
- `#/sign-link?cid=<CID>`: the user picks one paired recipient with pinned signing keys
  (presence-v1), confirms, and P2PMFA makes the token. If `window.opener` exists, it posts
  `{source: 'p2pmfa', type: 'link-token', cid, token}` to the opener, targeting the origin the
  user saw named on the screen ("Send this proof back to https://pages.hashbin.page?"), never
  `'*'`. It always offers Copy as well.
- `#/verify-link?cid=<CID>&token=<token>`: tries the pairs whose incoming direction matches,
  shows "Signed for you by <pair name>, <trust level>, on <date>" or "Could not verify — call
  back on a number you already know". It returns nothing to any other page. Expired, wrong CID,
  wrong direction, unknown pair and tampered tokens each have a plain reason.
- A verified link is not an approval: it says who shared it, not that the content is safe.

## Order

FK1 first (no new cryptography), then the FK2 spec and vectors (the kit's signed-link reader
waits on the spec), then the screens. Update `disclosures/` and the disclosure check with each.
