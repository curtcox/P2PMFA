/**
 * H6 physical slow-down button webhook (PebbleWatchButton, smartwatch, Bluetooth button, Shortcut)
 * running on the owner's own Twilio account. Off unless SLOWDOWN_TOKEN, GUARDED_NUMBER and
 * CIRCLE_NUMBERS are configured. Enforces a 10-minute cooldown with Sync optimistic concurrency.
 */
/* global Runtime */
const { timingSafeEqual } = require('node:crypto');

const DOC_NAME = 'gl-slowdown-last';

async function claimCooldown(service, g, now) {
  for (let i = 0; i < 3; i++) {
    let doc = null;
    try {
      doc = await service.documents(DOC_NAME).fetch();
    } catch (error) {
      if (!error || error.status !== 404) throw error;
    }
    if (!doc) {
      try {
        await service.documents.create({ uniqueName: DOC_NAME, data: { lastAt: now }, ttl: 86400 });
        return { allowed: true, remainingSeconds: 0 };
      } catch (error) {
        if (error && error.status === 409) continue;
        throw error;
      }
    }
    const check = g.guardSlowdownCooldown(doc.data && doc.data.lastAt, now);
    if (!check.allowed) return check;
    try {
      await service.documents(DOC_NAME).update({ data: { lastAt: now }, ifMatch: doc.revision });
      return { allowed: true, remainingSeconds: 0 };
    } catch (error) {
      if (error && (error.status === 412 || error.code === 54103)) continue;
      throw error;
    }
  }
  return { allowed: false, remainingSeconds: Math.ceil(g.GUARD_SLOWDOWN_COOLDOWN_MS / 1000) };
}

exports.handler = async (context, event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  const config = g.guardConfig(context);
  if (!config.ok || !config.slowdownToken) return rt.json(callback, 404, { ok: false, error: 'Slow-down webhook is off.' });
  const header = event.request && event.request.headers && event.request.headers.authorization;
  if (!g.guardTokenAuthorized(header, config.slowdownToken, timingSafeEqual)) {
    return rt.json(callback, 401, { ok: false, error: 'Authorization required.' });
  }
  const service = rt.sync(context, config);
  const now = typeof context._now === 'function' ? context._now() : Date.now();
  let claim;
  try {
    claim = await claimCooldown(service, g, now);
  } catch (error) {
    console.error('slowdown-webhook', error && error.message);
    return rt.json(callback, 503, { ok: false, error: 'Could not verify slow-down cooldown.' });
  }
  if (!claim.allowed) {
    return rt.json(callback, 200, { ok: true, called: 0, cooldownRemainingSeconds: claim.remainingSeconds });
  }
  const base = rt.base(context);
  const client = context.getTwilioClient();
  const results = await Promise.all(config.circle.map((to) => client.calls.create({
    to,
    from: config.guardedNumber,
    url: `${base}/slowdown-circle-call`,
    method: 'POST',
    timeout: 25,
  }).then(() => true).catch((error) => {
    console.error('slowdown-circle', error && error.message);
    return false;
  })));
  const called = results.filter(Boolean).length;
  return rt.json(callback, 200, { ok: true, called, cooldownSeconds: Math.round(g.GUARD_SLOWDOWN_COOLDOWN_MS / 1000) });
};
