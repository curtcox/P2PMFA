/** Played to the owner when they pick up: who, what was said, any warning, and a choice. */
/* global Runtime */
exports.handler = async (context, event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  const config = g.guardConfig(context);
  const parent = g.guardSid(event.parent);
  if (!config.ok || !parent) return rt.reply(callback, g.guardGoodbyeOwner(config, 'This guarded line call could not be found. Goodbye.'));
  const { data } = await rt.readState(context, config, parent);
  return rt.reply(callback, g.guardWhisper(config, { callerText: data.callerText || '', intro: data.intro || '', flags: data.flags || [] }, parent, rt.base(context)));
};
