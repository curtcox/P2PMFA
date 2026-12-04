/** Outgoing call to a circle member after a warning. */
/* global Runtime */
exports.handler = (context, event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  const config = g.guardConfig(context);
  const parent = g.guardSid(event.parent);
  if (!config.ok || !parent) return rt.reply(callback, g.guardGoodbyeOwner(config, 'Goodbye.'));
  return rt.reply(callback, g.guardCircleCall(config, parent, rt.base(context)));
};
