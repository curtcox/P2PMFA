import { isPairId } from './js/core/protocol.js';
import { handleAlertPush, stopWorkerPush } from './js/push-inbox.js';
/**
 * Offline cache for the app's own files. Same-origin only; no data is sent anywhere
 * (disclosures/id-app.json). VERSION is a hash of FILES: run `npm run sw:write`.
 */
const VERSION = 'p2pmfa-app-3ed4b174f7b4f1e8';
const FILES = [
  './',
  '.well-known/256t-app.json',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'js/app.js',
  'js/routes.js',
  'js/checks.js',
  'js/device-data.js',
  'js/limits.js',
  'js/hashbin-session.js',
  'js/link-proofs.js',
  'js/pairing.js',
  'js/pairs.js',
  'js/paper-sheets.js',
  'js/pause.js',
  'js/private-questions.js',
  'js/profile.js',
  'js/request-kinds.js',
  'js/response-notes.js',
  'js/call-log-monitor.js',
  'js/screens/call-log.js',
  'js/core/link-check.js',
  'js/core/link-sign.js',
  'js/link-callback.js',
  'js/link-check-input.js',
  'js/screens/link-check.js',
  'js/screens/link-sign.js',
  'js/account-circle-storage.js',
  'js/providers/account-circle.js',
  'js/screens/account-circle.js',
  'js/disclosures-online.js',
  'js/disclosures-local.js',
  'js/reminders.js',
  'js/reminder-storage.js',
  'js/reminder-receipts.js',
  'js/screens/reminder-receipts.js',
  'js/providers/reminder-receipt.js',
  'js/screens/reminders.js',
  'js/background-alerts.js',
  'js/push-inbox.js',
  'js/presence-state.js',
  'js/presence-mailbox.js',
  'js/presence-intents.js',
  'js/screens/presence.js',
  'js/screens/presence-controls.js',
  'js/screens/signed-check.js',
  'js/paired-message.js',
  'js/practice-storage.js',
  'js/providers/hashbin-practice.js',
  'js/providers/hashbin-operation.js',
  'js/providers/circle-policy.js',
  'js/screens/practice.js',
  'js/alert-dispatch.js',
  'js/alert-inbox.js',
  'js/saved-alerts.js',
  'js/saved-route-session.js',
  'js/alert-outbox.js',
  'js/callback-outbox.js',
  'js/alert-storage.js',
  'js/device-unlock.js',
  'js/disclosures.js',
  'js/evidence.js',
  'js/evidence-publication.js',
  'js/evidence-publish-storage.js',
  'js/providers/evidence-readback.js',
  'js/providers/evidence-permissions.js',
  'js/screens/evidence-publish.js',
  'js/messages.js',
  'js/online-alerts.js',
  'js/alert-grants.js',
  'js/screens/alerts.js',
  'js/qr.js',
  'js/providers/cronly.js',
  'js/providers/cronly-setup.js',
  'js/providers/http.js',
  'js/providers/dba-frame.js',
  'js/providers/subetha.js',
  'js/providers/subetha-setup.js',
  'js/problem-log.js',
  'js/problem-reports.js',
  'js/reports-config.js',
  'js/providers/problem-reports.js',
  'js/red-flags.js',
  'js/payment-change.js',
  'js/relations.js',
  'js/screens/payment-change.js',
  'js/office.js',
  'js/screens/office.js',
  'js/meeting.js',
  'js/screens/meeting.js',
  'js/listener.js',
  'js/screens/listen.js',
  'js/guarded-line-config.js',
  'js/screens/guarded-line.js',
  'js/safety-guides.js',
  'js/services.js',
  'js/sharing.js',
  'js/store.js',
  'js/ui.js',
  'js/core/bytes.js',
  'js/core/circle-alert.js',
  'js/core/protocol.js',
  'js/core/presence.js',
  'js/core/vouch.js',
  'js/core/words.js',
  'js/screens/about.js',
  'js/screens/checks.js',
  'js/screens/disclosures.js',
  'js/screens/evidence.js',
  'js/screens/grid.js',
  'js/screens/home.js',
  'js/screens/limits.js',
  'js/screens/not-found.js',
  'js/screens/pair.js',
  'js/screens/pairview.js',
  'js/screens/prompts.js',
  'js/screens/redflags.js',
  'js/screens/response.js',
  'js/screens/slowdown.js',
  'js/screens/callback.js',
  'js/screens/page-session.js',
  'js/screens/private-view.js',
  'js/screens/route-connection.js',
  'js/screens/sharing-parts.js',
  'js/screens/inbox.js',
  'js/screens/receive.js',
  'js/screens/unlock.js',
  'js/screens/tokens.js',
  'js/screens/vouch.js',
  'vendor/fragment-kit/LICENSE',
  'vendor/fragment-kit/src/connect/config.js',
  'vendor/fragment-kit/src/connect/dba.js',
  'vendor/fragment-kit/src/connect/errors.js',
  'vendor/fragment-kit/src/connect/strict.js',
  'vendor/fragment-kit/src/core/bytes.js',
  'vendor/fragment-kit/src/core/callbacks.js',
  'vendor/fragment-kit/src/core/cid.js',
  'vendor/fragment-kit/src/core/storage.js',
  'vendor/fragment-kit/src/qr/decoder.js',
  'vendor/fragment-kit/src/qr/encode.js',
  'vendor/fragment-kit/src/qr/scan.js',
  'vendor/fragment-kit/src/ui/dialog.js',
  'vendor/fragment-kit/vendor/LICENSE-jsQR',
  'vendor/fragment-kit/vendor/jsqr/jsQR-fk.js',
  'vendor/fragment-kit/vendor/jsqr/package.json',
  'vendor/subetha-reports/LICENSE',
  'vendor/subetha-reports/reports.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(caches.match(event.request, { ignoreSearch: true }).then((hit) => hit || fetch(event.request)));
});

self.addEventListener('push', event => event.waitUntil(handleAlertPush(event.data?.text(), self.registration)));
self.addEventListener('message', event => {
  if (event.data?.type === 'p2pmfa-stop-background' && event.source?.url && new URL(event.source.url).origin === self.location.origin) {
    event.waitUntil(stopWorkerPush(self.registration).catch(() => {}));
  }
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const pairId = event.notification.data?.pairId;
  if (!isPairId(pairId)) return;
  event.waitUntil(self.clients.openWindow(new URL(`/#/p/${pairId}/inbox`, self.location.origin).href));
});
