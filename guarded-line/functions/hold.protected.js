/** Wait and hold message for the caller (no outside music URL). */
/* global Runtime */
exports.handler = (context, _event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  return rt.reply(callback, g.guardHold(g.guardConfig(context), rt.base(context)));
};
