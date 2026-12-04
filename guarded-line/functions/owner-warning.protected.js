/** The owner, taken aside from the conference, hears the warning and chooses. */
/* global Runtime */
exports.handler = async (context, event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  const config = g.guardConfig(context);
  const parent = g.guardSid(event.parent);
  if (!config.ok || !parent) return rt.reply(callback, g.guardGoodbyeOwner(config, 'Goodbye.'));
  const { data } = await rt.readState(context, config, parent);
  const warning = data.warning || { titles: [], respond: false };
  return rt.reply(callback, g.guardOwnerWarning(config, warning, parent, rt.base(context)));
};
