/** After the caller says who they are: save call state, ring the owner, hold the caller. */
/* global Runtime */
exports.handler = async (context, event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  const config = g.guardConfig(context);
  const parent = g.guardSid(event.CallSid);
  if (!config.ok || !parent) return rt.reply(callback, g.guardGoodbyeCaller(config));
  const intro = event.known === '1' && event.words !== '1' ? '' : g.guardClean(event.SpeechResult, g.GUARD_MAX_INTRO);
  const label = g.guardCallerLabel(config, event.From);
  const state = { callerText: label.text, intro, flags: g.guardIntroFlags(intro), accepted: false, ownerSid: null, flagged: [], prev: '', held: false, circleCalled: false, warning: null };
  const base = rt.base(context);
  try {
    const service = rt.sync(context, config);
    await service.documents.create({ uniqueName: rt.docName(parent), data: state, ttl: config.ttl });
    await service.syncLists.create({ uniqueName: rt.listName(parent), ttl: config.ttl });
    const existingLatest = await service.documents('gl-latest').fetch().then((doc) => doc.data).catch(() => null);
    const latestData = { parent, recent: g.guardRecentSids(existingLatest, parent) };
    await service.documents('gl-latest').update({ data: latestData, ttl: config.ttl })
      .catch(() => service.documents.create({ uniqueName: 'gl-latest', data: latestData, ttl: config.ttl }));
    const owner = await context.getTwilioClient().calls.create({
      to: config.ownerNumber,
      from: event.To,
      url: `${base}/owner-whisper?parent=${parent}`,
      method: 'POST',
      statusCallback: `${base}/owner-status?parent=${parent}`,
      statusCallbackMethod: 'POST',
      statusCallbackEvent: ['completed'],
      timeout: 25,
    });
    await rt.updateState(context, config, parent, (data) => ({ ...data, ownerSid: owner.sid }));
  } catch (error) {
    console.error('screened', error && error.message);
    return rt.reply(callback, g.guardGoodbyeCaller(config));
  }
  return rt.reply(callback, g.guardScreened(config, parent, base));
};
