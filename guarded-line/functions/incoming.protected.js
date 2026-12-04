/** Every call starts here: announcement first, then screening. */
/* global Runtime */
exports.handler = (context, event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  return rt.reply(callback, g.guardIncoming(g.guardConfig(context), event, rt.base(context)));
};
