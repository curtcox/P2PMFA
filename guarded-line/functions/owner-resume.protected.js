/** After a warning: 1 takes the caller off hold and rejoins; anything else ends the call. */
/* global Runtime */
exports.handler = async (context, event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  const config = g.guardConfig(context);
  const parent = g.guardSid(event.parent);
  if (!config.ok || !parent) return rt.reply(callback, g.guardGoodbyeOwner(config, 'Goodbye.'));
  if (event.Digits === '1') {
    await rt.updateState(context, config, parent, (data) => ({ ...data, held: false }));
    const participant = await rt.callerParticipant(context, parent).catch(() => null);
    if (participant) await participant.update({ hold: false }).catch(() => {});
    return rt.reply(callback, g.guardOwnerJoin(config, parent, false));
  }
  await rt.updateCall(context, parent, { status: 'completed' });
  return rt.reply(callback, g.guardGoodbyeOwner(config, 'The call has ended. If you want to, call them back on a number you already have. Goodbye.'));
};
