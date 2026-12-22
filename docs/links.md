# Inbound URL forms

P2PMFA accepts links in its URL fragment so other apps (such as Fragment Kit apps) and physical
triggers (such as NFC tags) can open specific flows directly.

The routes are defined once, in [`app/js/routes.js`](../app/js/routes.js). `routes.test.js` checks
that every route below opens a screen and that "Works before setup" is stated exactly where it is true.

Every inbound link follows these rules:

- **Nothing leaves the device on arrival.** Opening a link never sends a network request, reveals
  spoken words, or chooses a person automatically.
- **Strict validation.** Unknown routes, unknown or repeated parameters, oversized fragments, and
  invalid 256t CIDs are rejected visibly rather than ignored or stripped.

## Document and signed-link routes

| Route | Parameters | Purpose | Spec |
|-------|------------|---------|------|
| `#/check` or `#/check?cid=<CID>` | Optional `cid` (valid 256t CID); max hash length 512 | Ask whether a paired person sent a shared document using spoken words bound to the full CID. Works before setup. | [spec/link-check-v1.md](../spec/link-check-v1.md) |
| `#/sign-link` or `#/sign-link?cid=<CID>` | Optional `cid` (valid 256t CID); max hash length 1,024; optional `#r1.` query parameters (`return`, `state`, optional `verb=sign`) | Make a `P2PMFA-LINK1.` proof for one paired person who has pinned signing keys. | [spec/link-v1.md](../spec/link-v1.md) |
| `#/verify-link?cid=<CID>&token=<token>` | Required `cid` and `token`; max hash length 1,024 | Verify a `P2PMFA-LINK1.` proof locally against confirmed pairs; writes no history. | [spec/link-v1.md](../spec/link-v1.md) |

## Offline safety and token routes

| Route | Parameters | Purpose |
|-------|------------|---------|
| `#/slow-down` or `#/slow-down?from=nfc` | Optional `from=nfc` only | Open the 10-minute pause timer, spoken hang-up script, and checklist. Works before setup. |
| `#/red-flags` | None | Open the offline red-flag checklist and text/transcript checker. Works before setup. |
| `#/response` | None | Open the golden-hour damage-control runbook. |
| `#/evidence` | None | Open encrypted response notes offline with their two files. Works before setup. |
| `#/p/<32-hex-pair-id>/check` | None | Open the everyday word-check screen for a specific saved pair (useful for NFC tags). |
| `#/p/<32-hex-pair-id>/callback` | None | Open the short callback-request screen for a specific saved pair. |

Any other `#/…` route, unknown query parameter, or missing pair/sheet ID shows a visible error
screen and leaves saved state unchanged.

## Return-URL callbacks (`#r1.`)

Another app may open `#/sign-link` with the Fragment Kit `#r1.` query parameters
(`?return=<URL>&state=<nonce>&verb=sign#/sign-link?cid=<CID>`):

- `return`, `state`, and `verb` are read and stripped from the address bar immediately via
  `history.replaceState`.
- Only `#/sign-link` with `verb` omitted or `sign` is accepted; invalid parameters, unsupported
  verbs, or callbacks on other routes show an error without navigating.
- Nothing is signed or returned on arrival. After the user chooses a pair and confirms, the screen
  names the exact return origin and offers explicit buttons to return `#r1.<base64url JSON>` with
  `{ok: {cid, token}}` or `{cancelled: true}`, alongside Copy.

## Capability manifest

The app serves a data-only [256t capability manifest](../app/.well-known/256t-app.json) at
`/.well-known/256t-app.json` with `Access-Control-Allow-Origin: *`. `npm run services:write` keeps
its `origin` and `links.docs` aligned with `app/js/services.js` when self-hosting a fork.
