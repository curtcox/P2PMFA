/** The owner's call ended. Never leave the caller waiting alone. */
/* global Runtime */
exports.handler = async (context, event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  const config = g.guardConfig(context);
  const parent = g.guardSid(event.parent);
  if (!config.ok || !parent) return callback(null, {});
  let state = {};
  try {
    state = (await rt.readState(context, config, parent)).data;
  } catch {
    // Missing state: treat as not accepted so the caller is told and released.
  }
  if (state.declined) return callback(null, {});
  if (state.accepted) await rt.updateCall(context, parent, { status: 'completed' });
  else await rt.updateCall(context, parent, { twiml: g.guardGoodbyeCaller(config, rt.base(context)) });
  return callback(null, {});
};
