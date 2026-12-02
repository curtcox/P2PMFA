# Disclosure statements

Principle 6 of the master plan: **say what leaves the device.** Each feature has one JSON file
here. `npm run check:disclosures` (in CI) fails when:

- a file in `app/` or `site/` is not covered by any statement's `files`;
- a file uses a network API (`fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`,
  `sendBeacon`, `RTCPeerConnection`, `importScripts`) or loads a remote resource
  (`<script src>`, `<link href>`, `<img src>`, `<iframe>`, `<form action>` to another host)
  that its statement does not list under `network`;
- a statement lists a `network` entry that no longer exists in the code (stale);
- a `_headers` file allows a `connect-src` host that no statement names;
- the feature's `summary` is missing from the page named in `shown_on`, so what people read in
  the app matches this file word for word.

## Format

```json
{
  "feature": "id-app",
  "title": "Human title",
  "files": ["app/"],
  "summary": "One plain sentence people read in the app.",
  "shown_on": "app/index.html",
  "sends": [
    { "what": "…", "to": "host or 'nobody'", "kept": "how long", "stop": "how to stop it" }
  ],
  "network": [
    { "file": "app/sw.js", "api": "fetch", "target": "same-origin", "why": "…" }
  ]
}
```

`files` are path prefixes. `target` is `same-origin` or a host name. Later features that send
data (circle alerts, side-channel checks, a guarded line) each add a statement here, and the
app's disclosure panel (S6) is built from these files.
