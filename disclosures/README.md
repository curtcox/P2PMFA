# Disclosure statements

Principle 6 of the master plan: **say what leaves the device.** Each feature has one JSON file
here. `npm run check:disclosures` (in CI) fails when:

- a file in `app/`, `site/` or `guarded-line/` is not covered by any statement's `files`;
- a file uses a network API (`fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`,
  `sendBeacon`, `RTCPeerConnection`, `importScripts`, `SpeechRecognition`) or loads a remote resource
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

## Offline panel text

Every statement covering app files has a `panel` entry, for example:

```json
"panel": { "label": "Encrypted note files", "route": "#/evidence", "mode": "device" }
```

Run `npm run disclosures:write` after editing a statement. It generates
`app/js/disclosures.js`, cached with the app; showing the panel makes no network request.
`npm run check:disclosures` also verifies that this generated text matches the JSON sources.
Current features work on the device; dormant provider adapters have mode `off` with an empty
`modes` array. A reviewed online feature says `"online": true` beside its title; it then needs mode `off`,
`"modes": ["own-account"]` and at least one `network` entry. The generator rejects any other remote
mode. Add the field only when the feature, its consent controls and its transport are implemented
and reviewed together. In code, name features with the generated `FEATURES` constants, not strings. A shared transport
may declare multiple target hosts; declarations are not a runtime allowlist.
The public site's statement is separate and is not part of the app panel.
