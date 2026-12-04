/** A circle member pressed a key: 1 joins the call (with a tone), anything else hangs up. */
/* global Runtime */
exports.handler = (context, event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  const config = g.guardConfig(context);
  const parent = g.guardSid(event.parent);
  if (!config.ok || !parent || event.Digits !== '1') return rt.reply(callback, g.guardGoodbyeOwner(config, 'Goodbye.'));
  return rt.reply(callback, g.guardCircleJoin(config, parent));
};
