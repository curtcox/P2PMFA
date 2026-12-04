/** The owner pressed a key on the whisper: 1 joins the caller, anything else sends them away. */
/* global Runtime */
exports.handler = async (context, event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  const config = g.guardConfig(context);
  const parent = g.guardSid(event.parent);
  if (!config.ok || !parent) return rt.reply(callback, g.guardGoodbyeOwner(config, 'Goodbye.'));
  if (event.Digits === '1') {
    await rt.updateState(context, config, parent, (data) => ({ ...data, accepted: true }));
    return rt.reply(callback, g.guardOwnerJoin(config, parent));
  }
  await rt.updateState(context, config, parent, (data) => ({ ...data, declined: true }));
  await rt.updateCall(context, parent, { twiml: g.guardGoodbyeCaller(config) });
  return rt.reply(callback, g.guardGoodbyeOwner(config, 'The caller will hear that you are not available. Goodbye.'));
};
