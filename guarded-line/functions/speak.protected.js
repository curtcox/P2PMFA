/**
 * Optional ElevenLabs synthetic voice for fixed, non-personal screening prompts only.
 * Protected by Twilio signature. Never accepts arbitrary text, caller speech, names or numbers.
 * Off unless both ELEVENLABS_VOICE_ID and ELEVENLABS_API_KEY are set in the owner's Twilio .env.
 */
/* global Runtime, Twilio */
const MAX_AUDIO_BYTES = 512 * 1024;

exports.handler = async (context, event, callback) => {
  const rt = require(Runtime.getAssets()['/runtime.js'].path);
  const g = rt.guard();
  const config = g.guardConfig(context);
  const key = typeof event.k === 'string' ? event.k : '';
  if (!config.ok || !config.elevenLabsEnabled || !Object.hasOwn(g.GUARD_PROMPTS, key)) {
    return rt.text(callback, 404, 'Prompt audio is unavailable.');
  }
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(config.elevenLabsVoiceId)}`;
  const req = {
    method: 'POST',
    headers: {
      'xi-api-key': config.elevenLabsApiKey,
      Accept: 'audio/mpeg',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text: g.GUARD_PROMPTS[key],
      model_id: 'eleven_flash_v2_5',
    }),
    signal: AbortSignal.timeout(4000),
  };
  let upstream;
  try {
    upstream = typeof context._fetch === 'function' ? await context._fetch(url, req) : await fetch(url, req);
  } catch {
    return rt.text(callback, 502, 'Voice provider did not respond.');
  }
  if (!upstream || !upstream.ok) return rt.text(callback, 502, 'Voice provider returned an error.');
  let audio;
  try {
    audio = Buffer.from(await upstream.arrayBuffer());
  } catch {
    return rt.text(callback, 502, 'Could not read voice audio.');
  }
  if (!audio.length || audio.length > MAX_AUDIO_BYTES) return rt.text(callback, 502, 'Voice audio exceeded size limit.');
  const res = new Twilio.Response();
  res.setStatusCode(200);
  res.appendHeader('Content-Type', 'audio/mpeg');
  res.appendHeader('Cache-Control', 'private, max-age=3600');
  res.setBody(audio);
  return callback(null, res);
};
