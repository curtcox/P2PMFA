import { timingSafeEqual } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { bundleAll, OUTPUT, RED_FLAGS_OUTPUT } from '../../scripts/build-guarded-line.mjs';
import { readFileSync } from 'node:fs';
import {
  GUARD_ANNOUNCEMENT,
  guardAuthorized,
  guardConfig,
  guardDecide,
  guardEscape,
  guardIncoming,
  guardRecentSids,
  guardReviewTranscripts,
  guardScreened,
  guardTokenAuthorized,
  guardTranscriptLine,
  guardWhisper,
} from '../src/flow.js';
import { contextFor, fakeClient, installRuntime, invoke, loadFunction, PARENT, SYNC } from './fake-twilio.js';

const env = {
  OWNER_NUMBER: '+12025550123', OWNER_NAME: 'Grandma', ALLOW_LIST: '+12025550188=Sam', CIRCLE_NUMBERS: '+12025550177', SYNC_SERVICE_SID: SYNC,
};
const BASE = 'https://guard-1234.twil.io';
const transcriptEvent = (text, track = 'inbound_track') => ({
  CallSid: PARENT, To: '+12025550100', TranscriptionEvent: 'transcription-content', Final: 'true', Track: track,
  TranscriptionData: JSON.stringify({ transcript: text, confidence: 0.9 }),
});

describe('guarded-line flow', () => {
  it('bundled assets match their sources', () => {
    const built = bundleAll();
    expect(readFileSync(new URL('../assets/red-flags.private.js', import.meta.url), 'utf8')).toBe(built[RED_FLAGS_OUTPUT]);
    expect(readFileSync(new URL('../assets/guard.private.js', import.meta.url), 'utf8')).toBe(built[OUTPUT]);
  });

  it('validates config and fails closed', () => {
    expect(guardConfig(env).ok).toBe(true);
    const bad = guardConfig({ ...env, OWNER_NUMBER: '+442071234567', ALLOW_LIST: '+12025550188', CIRCLE_NUMBERS: '+12025550123', EXPORT_TOKEN: 'short' });
    expect(bad.ok).toBe(false);
    expect(bad.errors.join('\n')).toMatch(/OWNER_NUMBER/);
    expect(bad.errors.join('\n')).toMatch(/needs a name/);
    expect(bad.errors.join('\n')).toMatch(/EXPORT_TOKEN/);
    expect(guardConfig({ ...env, OWNER_NAME: '<Say>' }).ok).toBe(false);
    expect(guardConfig({ ...env, TRANSCRIPT_TTL_SECONDS: '99' }).ok).toBe(false);
    const xml = guardIncoming(bad, { From: '+12025550199' }, BASE);
    expect(xml).toContain(GUARD_ANNOUNCEMENT);
    expect(xml).toContain('not set up');
    expect(xml).not.toContain('<Dial');
  });

  it('always announces first; known caller ID is never proof', () => {
    const config = guardConfig(env);
    const unknown = guardIncoming(config, { From: '+12025550199' }, BASE);
    expect(unknown.indexOf(GUARD_ANNOUNCEMENT)).toBeLessThan(unknown.indexOf('<Gather'));
    expect(unknown).toContain('say your name');
    const known = guardIncoming(config, { From: '+12025550188' }, BASE);
    expect(known.indexOf(GUARD_ANNOUNCEMENT)).toBeLessThan(known.indexOf('<Redirect'));
    const whisper = guardWhisper(config, { callerText: 'Caller ID shows Sam. Caller ID can be faked, so ask for their words before anything else.', intro: '', flags: [] }, PARENT, BASE);
    expect(whisper).toContain('can be faked');

    const wordsConfig = guardConfig({ ...env, ASK_FOR_WORDS: 'true' });
    const knownWords = guardIncoming(wordsConfig, { From: '+12025550188' }, BASE);
    expect(knownWords).toContain('code words');
    expect(knownWords).toContain('known=1&amp;words=1');
    const unknownWords = guardIncoming(wordsConfig, { From: '+12025550199' }, BASE);
    expect(unknownWords).toContain('code words');
    const wordsWhisper = guardWhisper(wordsConfig, { callerText: 'Caller ID shows Sam.', intro: 'maple river clock', flags: [] }, PARENT, BASE);
    expect(wordsWhisper).toContain('Check any code words');
    expect(wordsWhisper).toContain('maple river clock');
  });

  it('uses /speak <Play> only for fixed prompts when ElevenLabs is enabled', () => {
    const elConfig = guardConfig({ ...env, ELEVENLABS_VOICE_ID: 'VoiceId123456', ELEVENLABS_API_KEY: 'el_test_key_1234567890' });
    expect(elConfig.elevenLabsEnabled).toBe(true);
    const xml = guardIncoming(elConfig, { From: '+12025550199' }, BASE);
    expect(xml).toContain(`<Play>${BASE}/speak?k=announcement</Play>`);
    expect(xml).toContain(`<Play>${BASE}/speak?k=ask-name</Play>`);
  });

  it('escapes caller speech in TwiML', () => {
    const config = guardConfig(env);
    const xml = guardWhisper(config, { callerText: 'x', intro: '</Say><Dial>+19995551234</Dial>', flags: [] }, PARENT, BASE);
    expect(xml).not.toContain('<Dial>');
    expect(xml).toContain('&lt;/Say&gt;');
    expect(guardEscape(`"'&`)).toBe('&quot;&apos;&amp;');
  });

  it('transcribes both sides as text into the call conference', () => {
    const xml = guardScreened(guardConfig(env), PARENT, BASE);
    expect(xml).toContain('track="both_tracks"');
    expect(xml).toContain(`gl-${PARENT}`);
    expect(xml).not.toMatch(/<Record/);
  });

  it('parses final transcript lines and raises each warning once', () => {
    expect(guardTranscriptLine({ ...transcriptEvent('hi'), Final: 'false' })).toBeNull();
    expect(guardTranscriptLine({ ...transcriptEvent('hi'), TranscriptionData: '{bad' })).toBeNull();
    expect(guardTranscriptLine(transcriptEvent('hi', 'outbound_track'))).toEqual({ speaker: 'your side', text: 'hi' });
    let state = { flagged: [], prev: '' };
    const a = guardDecide(state, 'Go buy gift cards and read me the numbers.');
    expect(a.newTitles.length).toBeGreaterThan(0);
    state = a.state;
    expect(guardDecide(state, 'Buy more gift cards and send me the codes.').newTitles).toEqual([]);
    const loss = guardDecide(state, 'I already wired the money to the safe account.');
    expect(loss.respond).toBe(true);
  });

  it('checks the export password in constant time (Basic and Bearer)', () => {
    const token = 't'.repeat(40);
    const header = (p) => `Basic ${Buffer.from(`me:${p}`).toString('base64')}`;
    expect(guardAuthorized(header(token), token, timingSafeEqual)).toBe(true);
    expect(guardAuthorized(header('t'.repeat(39)), token, timingSafeEqual)).toBe(false);
    expect(guardAuthorized(undefined, token, timingSafeEqual)).toBe(false);
    expect(guardAuthorized(header(token), '', timingSafeEqual)).toBe(false);
    expect(guardTokenAuthorized(`Bearer ${token}`, token, timingSafeEqual)).toBe(true);
    expect(guardTokenAuthorized(`Bearer ${'t'.repeat(39)}`, token, timingSafeEqual)).toBe(false);
    expect(guardTokenAuthorized(header(token), token, timingSafeEqual)).toBe(true);
  });

  it('tracks recent call SIDs and summarizes review without raw transcript text', () => {
    const s2 = `CA${'c'.repeat(32)}`;
    expect(guardRecentSids({ parent: PARENT, recent: [PARENT, 'bad'] }, s2)).toEqual([s2, PARENT]);
    const summary = guardReviewTranscripts([
      { callSid: PARENT, lines: ['Caller: Buy gift cards for bail and read me the numbers. Secret 123456.'] },
      { callSid: s2, lines: ['Caller: See you Sunday at 5!'] },
    ]);
    expect(summary.ok).toBe(true);
    expect(summary.callsChecked).toBe(2);
    expect(summary.level).toBe('pause');
    expect(summary.flaggedCalls).toHaveLength(1);
    expect(summary.flaggedCalls[0].callSid).toBe(PARENT);
    expect(JSON.stringify(summary)).not.toContain('123456');
  });
});

describe('guarded-line Functions', () => {
  beforeAll(installRuntime);

  async function acceptedCall() {
    const fake = fakeClient();
    const ctx = contextFor(fake.client);
    const res = await invoke(loadFunction('screened.protected'), ctx, { CallSid: PARENT, From: '+12025550199', To: '+12025550100', SpeechResult: 'It is your grandson. Buy gift cards for my bail and read me the numbers' });
    expect(res.body).toContain('<Conference');
    const create = fake.log.find((l) => l[0] === 'call.create');
    expect(create[2].to).toBe('+12025550123');
    const ownerSid = create[1];
    const whisper = await invoke(loadFunction('owner-whisper.protected'), ctx, { parent: PARENT });
    expect(whisper.body).toContain('Warning sign');
    expect(whisper.body).toContain('grandson');
    const accept = await invoke(loadFunction('owner-accept.protected'), ctx, { parent: PARENT, Digits: '1' });
    expect(accept.body).toContain('Ask for their words');
    fake.conferences.set(`gl-${PARENT}`, 'CF1');
    return { fake, ctx, ownerSid };
  }

  it('screens, rings the owner with a whisper and joins on 1', async () => {
    const { fake } = await acceptedCall();
    expect(fake.docs.get(`gl-${PARENT}`).data.accepted).toBe(true);
    expect(fake.docs.get('gl-latest').data.parent).toBe(PARENT);
  });

  it('on a warning holds the caller, warns the owner aside, calls the circle once, then resumes', async () => {
    const { fake, ctx, ownerSid } = await acceptedCall();
    const transcript = loadFunction('transcript.protected');
    await invoke(transcript, ctx, transcriptEvent('Hi Grandma, it is me.'));
    expect(fake.log.filter((l) => l[0] === 'participant.update')).toHaveLength(0);

    await invoke(transcript, ctx, transcriptEvent('Do not tell Mom. Go buy gift cards and read me the numbers.'));
    const hold = fake.log.find((l) => l[0] === 'participant.update');
    expect(hold.slice(1, 3)).toEqual(['CF1', PARENT]);
    expect(hold[3].hold).toBe(true);
    expect(fake.log.find((l) => l[0] === 'call.update' && l[1] === ownerSid)[2].url).toContain('/owner-warning');
    const circleCalls = () => fake.log.filter((l) => l[0] === 'call.create' && l[2].to === '+12025550177');
    expect(circleCalls()).toHaveLength(1);

    const warning = await invoke(loadFunction('owner-warning.protected'), ctx, { parent: PARENT });
    expect(warning.body).toContain('cannot hear you');
    expect(warning.body).toContain('Gift cards');

    // A second warning while held does not repeat the hold or the circle call.
    await invoke(transcript, ctx, transcriptEvent('Go to the bitcoin machine and deposit the cash.'));
    expect(fake.log.filter((l) => l[0] === 'participant.update')).toHaveLength(1);

    const resume = await invoke(loadFunction('owner-resume.protected'), ctx, { parent: PARENT, Digits: '1' });
    expect(resume.body).toContain('<Conference');
    expect(fake.log.filter((l) => l[0] === 'participant.update').at(-1)[3]).toEqual({ hold: false });

    // Later warnings take the owner aside again but never call the circle twice.
    await invoke(transcript, ctx, transcriptEvent('I already wired the money to the safe account.', 'outbound_track'));
    expect(fake.log.filter((l) => l[0] === 'participant.update' && l[3].hold === true)).toHaveLength(2);
    expect(fake.docs.get(`gl-${PARENT}`).data.warning.respond).toBe(true);
    expect(circleCalls()).toHaveLength(1);

    const circle = await invoke(loadFunction('circle-call.protected'), ctx, { parent: PARENT });
    expect(circle.body).toContain('possible scam call');
    expect((await invoke(loadFunction('circle-join.protected'), ctx, { parent: PARENT, Digits: '1' })).body).toContain('<Conference');
    expect((await invoke(loadFunction('circle-join.protected'), ctx, { parent: PARENT, Digits: '2' })).body).not.toContain('<Conference');
  });

  it('ending after a warning ends the caller too; declining sends them away once', async () => {
    const { fake, ctx } = await acceptedCall();
    await invoke(loadFunction('owner-resume.protected'), ctx, { parent: PARENT, Digits: '2' });
    expect(fake.log.find((l) => l[0] === 'call.update' && l[1] === PARENT)[2]).toEqual({ status: 'completed' });

    const other = fakeClient();
    const ctx2 = contextFor(other.client);
    await invoke(loadFunction('screened.protected'), ctx2, { CallSid: PARENT, From: '+12025550199', To: '+12025550100', SpeechResult: 'Hello' });
    await invoke(loadFunction('owner-accept.protected'), ctx2, { parent: PARENT, Digits: '2' });
    await invoke(loadFunction('owner-status.protected'), ctx2, { parent: PARENT, CallStatus: 'completed' });
    const updates = other.log.filter((l) => l[0] === 'call.update' && l[1] === PARENT);
    expect(updates).toHaveLength(1);
    expect(updates[0][2].twiml).toContain('cannot take your call');
  });

  it('owner not answering releases the caller', async () => {
    const fake = fakeClient();
    const ctx = contextFor(fake.client);
    await invoke(loadFunction('screened.protected'), ctx, { CallSid: PARENT, From: '+12025550199', To: '+12025550100', SpeechResult: 'Hello' });
    await invoke(loadFunction('owner-status.protected'), ctx, { parent: PARENT, CallStatus: 'no-answer' });
    expect(fake.log.find((l) => l[0] === 'call.update' && l[1] === PARENT)[2].twiml).toContain('cannot take your call');
  });

  it('rejects bad call ids and an unconfigured line without calling anyone', async () => {
    const fake = fakeClient();
    const res = await invoke(loadFunction('screened.protected'), contextFor(fake.client, { OWNER_NUMBER: '' }), { CallSid: PARENT, SpeechResult: 'hi' });
    expect(res.body).toContain('cannot take your call');
    expect(await invoke(loadFunction('owner-whisper.protected'), contextFor(fake.client), { parent: '../x' })).toBeTruthy();
    expect(fake.log).toEqual([]);
    const incoming = await invoke(loadFunction('incoming.protected'), contextFor(fake.client), { From: '+12025550199' });
    expect(incoming.headers['Content-Type']).toBe('text/xml');
    expect(incoming.body).toContain(GUARD_ANNOUNCEMENT);
  });

  it('exports the latest transcript only with the token, as text for the app review', async () => {
    const { fake, ctx } = await acceptedCall();
    await invoke(loadFunction('transcript.protected'), ctx, transcriptEvent('Go buy gift cards and read me the numbers.'));
    const exportFn = loadFunction('transcript-export');
    expect((await invoke(exportFn, ctx, {})).status).toBe(401);
    const auth = `Basic ${Buffer.from(`me:${'x'.repeat(40)}`).toString('base64')}`;
    const ok = await invoke(exportFn, ctx, { request: { headers: { authorization: auth } } });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatch(/Caller: Go buy gift cards/);
    expect((await invoke(exportFn, contextFor(fake.client, { EXPORT_TOKEN: '' }), {})).status).toBe(404);
  });

  it('reviews recent transcripts via /transcript-review without returning raw text', async () => {
    const { fake, ctx } = await acceptedCall();
    await invoke(loadFunction('transcript.protected'), ctx, transcriptEvent('I already wired the money to the safe account. PIN 777666.', 'outbound_track'));
    const reviewFn = loadFunction('transcript-review');
    expect((await invoke(reviewFn, ctx, {})).status).toBe(401);
    const bearer = `Bearer ${'x'.repeat(40)}`;
    const ok = await invoke(reviewFn, ctx, { request: { headers: { authorization: bearer } } });
    expect(ok.status).toBe(200);
    const body = JSON.parse(ok.body);
    expect(body.ok).toBe(true);
    expect(body.level).toBe('respond');
    expect(body.flaggedCalls).toHaveLength(1);
    expect(body.flaggedCalls[0].lossSignals.length).toBeGreaterThan(0);
    expect(ok.body).not.toContain('777666');
    expect((await invoke(reviewFn, contextFor(fake.client, { EXPORT_TOKEN: '' }), {})).status).toBe(404);
  });

  it('speaks only allow-listed fixed prompts through ElevenLabs when configured', async () => {
    const fake = fakeClient();
    const speakFn = loadFunction('speak.protected');
    expect((await invoke(speakFn, contextFor(fake.client), { k: 'announcement' })).status).toBe(404);

    const calls = [];
    const elCtx = contextFor(fake.client, {
      ELEVENLABS_VOICE_ID: 'VoiceId123456',
      ELEVENLABS_API_KEY: 'el_test_key_1234567890',
      _fetch: async (url, req) => {
        calls.push({ url, req });
        return { ok: true, arrayBuffer: async () => new Uint8Array([0x49, 0x44, 0x33]).buffer };
      },
    });
    expect((await invoke(speakFn, elCtx, { k: 'arbitrary-text' })).status).toBe(404);
    expect(calls).toHaveLength(0);

    const ok = await invoke(speakFn, elCtx, { k: 'announcement' });
    expect(ok.status).toBe(200);
    expect(ok.headers['Content-Type']).toBe('audio/mpeg');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.elevenlabs.io/v1/text-to-speech/VoiceId123456');
    expect(JSON.parse(calls[0].req.body).text).toBe(GUARD_ANNOUNCEMENT);
    expect(calls[0].req.body).not.toContain('Grandma');
  });

  it('triggers H6 slow-down circle calls once per 10-minute cooldown via /slowdown-webhook', async () => {
    const fake = fakeClient();
    const webhookFn = loadFunction('slowdown-webhook');
    const circleCallFn = loadFunction('slowdown-circle-call.protected');
    expect((await invoke(webhookFn, contextFor(fake.client), {})).status).toBe(404);

    let now = 1_700_000_000_000;
    const token = 's'.repeat(40);
    const ctx = contextFor(fake.client, {
      GUARDED_NUMBER: '+12025550100',
      SLOWDOWN_TOKEN: token,
      _now: () => now,
    });

    expect((await invoke(webhookFn, ctx, {})).status).toBe(401);
    const auth = { request: { headers: { authorization: `Bearer ${token}` } } };
    const first = await invoke(webhookFn, ctx, auth);
    expect(first.status).toBe(200);
    expect(JSON.parse(first.body)).toEqual({ ok: true, called: 1, cooldownSeconds: 600 });
    expect(fake.log.filter((l) => l[0] === 'call.create' && l[2].to === '+12025550177')).toHaveLength(1);

    // Second press within 10 minutes makes zero additional calls.
    now += 60_000;
    const cooled = await invoke(webhookFn, ctx, auth);
    expect(cooled.status).toBe(200);
    expect(JSON.parse(cooled.body)).toEqual({ ok: true, called: 0, cooldownRemainingSeconds: 540 });
    expect(fake.log.filter((l) => l[0] === 'call.create')).toHaveLength(1);

    // After 10 minutes, another press is allowed.
    now += 600_000;
    const again = await invoke(webhookFn, ctx, auth);
    expect(JSON.parse(again.body).called).toBe(1);
    expect(fake.log.filter((l) => l[0] === 'call.create')).toHaveLength(2);

    const twiml = await invoke(circleCallFn, ctx, {});
    expect(twiml.body).toContain('slow-down alert for Grandma');
    expect(twiml.body).toContain('number you already have');
  });
});
