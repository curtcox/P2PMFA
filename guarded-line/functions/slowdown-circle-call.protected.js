/** TwiML message played to a circle member after a physical slow-down button trigger (H6). */
/* global Runtime */
exports.handler = (context, _event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  const config = g.guardConfig(context);
  if (!config.ok) return rt.reply(callback, g.guardGoodbyeOwner(config, 'This line is not set up yet. Goodbye.'));
  return rt.reply(callback, g.guardSlowdownCircleCall(config));
};
