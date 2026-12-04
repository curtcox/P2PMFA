/**
 * Text of the most recent call's transcript, for the app's offline transcript review (S9).
 * Public URL, but off unless EXPORT_TOKEN is set; the browser asks for the token as a password.
 */
/* global Runtime */
const { timingSafeEqual } = require('node:crypto');

exports.handler = async (context, event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  const config = g.guardConfig(context);
  if (!config.ok || !config.exportToken) return rt.text(callback, 404, 'Transcript export is off.');
  const header = event.request && event.request.headers && event.request.headers.authorization;
  if (!g.guardAuthorized(header, config.exportToken, timingSafeEqual)) {
    return rt.text(callback, 401, 'Enter your export token as the password.', { 'WWW-Authenticate': 'Basic realm="guarded line transcript", charset="UTF-8"' });
  }
  const service = rt.sync(context, config);
  let parent;
  try {
    parent = g.guardSid((await service.documents('gl-latest').fetch()).data.parent);
  } catch {
    parent = null;
  }
  if (!parent) return rt.text(callback, 404, 'No saved transcript. Transcripts are deleted automatically after a while.');
  const items = await service.syncLists(rt.listName(parent)).syncListItems.list({ order: 'asc', limit: 2000 }).catch(() => []);
  const lines = items.map((item) => `${item.data.at || ''} ${item.data.speaker === 'caller' ? 'Caller' : 'Your side'}: ${g.guardClean(item.data.text, g.GUARD_MAX_LINE)}`);
  return rt.text(callback, 200, `${lines.join('\n')}\n`, { 'Content-Disposition': 'attachment; filename="guarded-line-transcript.txt"' });
};
