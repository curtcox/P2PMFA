/**
 * Real-time transcription callback. Saves each final line as text, runs the rules, and on a new
 * warning holds the caller, takes the owner aside to warn them, and calls the circle once.
 */
/* global Runtime */
exports.handler = async (context, event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  const config = g.guardConfig(context);
  const parent = g.guardSid(event.CallSid);
  const line = g.guardTranscriptLine(event);
  if (!config.ok || !parent || !line) return callback(null, {});
  const base = rt.base(context);
  await rt.sync(context, config).syncLists(rt.listName(parent)).syncListItems
    .create({ data: { speaker: line.speaker, text: line.text, at: new Date().toISOString() }, ttl: config.ttl });

  let decision = null;
  const result = await rt.updateState(context, config, parent, (data) => {
    const d = g.guardDecide(data, line.text);
    decision = d;
    const act = d.newTitles.length > 0 && data.accepted && !data.held && data.ownerSid;
    return {
      ...d.state,
      held: data.held || Boolean(act),
      warning: act ? { titles: d.newTitles, respond: d.respond } : data.warning,
      circleCalled: data.circleCalled || Boolean(act && config.circle.length),
    };
  });
  const before = result.before || {};
  const now = result.data;
  if (!result.changed || !decision || !now.held || before.held) return callback(null, {});

  // A new warning while the owner is talking: hold the caller and take the owner aside.
  try {
    const participant = await rt.callerParticipant(context, parent);
    if (participant) await participant.update({ hold: true, holdUrl: `${base}/hold`, holdMethod: 'POST' });
  } catch (error) {
    console.error('hold', error && error.message);
  }
  await rt.updateCall(context, now.ownerSid, { url: `${base}/owner-warning?parent=${parent}`, method: 'POST' });
  if (now.circleCalled && !before.circleCalled) {
    const client = context.getTwilioClient();
    await Promise.all(config.circle.map((to) => client.calls.create({
      to,
      from: event.To || config.ownerNumber,
      url: `${base}/circle-call?parent=${parent}`,
      method: 'POST',
      timeout: 25,
    }).catch((error) => console.error('circle', error && error.message))));
  }
  return callback(null, {});
};
