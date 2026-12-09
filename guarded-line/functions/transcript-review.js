/**
 * S9 periodic call-log review endpoint on the owner's own Twilio account.
 * Runs the same rules as the app on recent saved transcripts and returns JSON signal counts and
 * titles only (never raw transcript lines). Off unless EXPORT_TOKEN is set.
 */
/* global Runtime */
const { timingSafeEqual } = require('node:crypto');

exports.handler = async (context, event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  const config = g.guardConfig(context);
  if (!config.ok || !config.exportToken) return rt.json(callback, 404, { ok: false, error: 'Transcript review is off.' });
  const header = event.request && event.request.headers && event.request.headers.authorization;
  if (!g.guardTokenAuthorized(header, config.exportToken, timingSafeEqual)) {
    return rt.json(callback, 401, { ok: false, error: 'Authorization required.' }, { 'WWW-Authenticate': 'Basic realm="guarded line review", charset="UTF-8"' });
  }
  const service = rt.sync(context, config);
  let latestData = null;
  try {
    latestData = (await service.documents('gl-latest').fetch()).data;
  } catch {
    latestData = null;
  }
  const sids = g.guardRecentSids(latestData);
  const calls = [];
  for (const callSid of sids) {
    const items = await service.syncLists(rt.listName(callSid)).syncListItems.list({ order: 'asc', limit: 2000 }).catch(() => []);
    if (!items.length) continue;
    const lines = items.map((item) => `${item.data.speaker === 'caller' ? 'Caller' : 'Your side'}: ${g.guardClean(item.data.text, g.GUARD_MAX_LINE)}`);
    calls.push({ callSid, lines });
  }
  return rt.json(callback, 200, g.guardReviewTranscripts(calls));
};
