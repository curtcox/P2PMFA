/**
 * Shared helpers for the guarded-line Functions: TwiML replies, per-call Sync state and the
 * few Twilio REST calls the flow needs. Everything stays in the owner's own Twilio account.
 */
'use strict';

/* global Runtime, Twilio */
const guard = () => require(Runtime.getAssets()['/guard.js'].path);

function base(context) {
  return `https://${context.DOMAIN_NAME}`;
}

function reply(callback, xml) {
  const res = new Twilio.Response();
  res.appendHeader('Content-Type', 'text/xml');
  res.setBody(xml);
  return callback(null, res);
}

function text(callback, status, body, headers = {}) {
  const res = new Twilio.Response();
  res.setStatusCode(status);
  res.appendHeader('Content-Type', 'text/plain; charset=utf-8');
  res.appendHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.appendHeader(k, v);
  res.setBody(body);
  return callback(null, res);
}

function json(callback, status, body, headers = {}) {
  const res = new Twilio.Response();
  res.setStatusCode(status);
  res.appendHeader('Content-Type', 'application/json; charset=utf-8');
  res.appendHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.appendHeader(k, v);
  res.setBody(JSON.stringify(body));
  return callback(null, res);
}

const docName = (parent) => `gl-${parent}`;
const listName = (parent) => `gl-${parent}-lines`;

function sync(context, config) {
  return context.getTwilioClient().sync.v1.services(config.syncService);
}

async function readState(context, config, parent) {
  const doc = await sync(context, config).documents(docName(parent)).fetch();
  return { data: doc.data || {}, revision: doc.revision };
}

/** Updates the call state with an optimistic revision check; returns false on a conflict. */
async function writeState(context, config, parent, data, revision) {
  try {
    await sync(context, config).documents(docName(parent)).update(revision ? { data, ifMatch: revision } : { data });
    return true;
  } catch (error) {
    if (error && (error.status === 412 || error.code === 54103)) return false;
    throw error;
  }
}

/** Read-modify-write with up to three tries. `change` returns the new data or null to skip. */
async function updateState(context, config, parent, change) {
  for (let i = 0; i < 3; i++) {
    const { data, revision } = await readState(context, config, parent);
    const next = change(data);
    if (!next) return { data, changed: false };
    if (await writeState(context, config, parent, next, revision)) return { data: next, changed: true, before: data };
  }
  throw new Error('Call state kept changing; giving up.');
}

async function callerParticipant(context, parent) {
  const client = context.getTwilioClient();
  const [conference] = await client.conferences.list({ friendlyName: guard().guardConference(parent), status: 'in-progress', limit: 1 });
  if (!conference) return null;
  return client.conferences(conference.sid).participants(parent);
}

/** Best effort: a call that already ended cannot be updated, which is fine here. */
async function updateCall(context, sid, params) {
  try {
    await context.getTwilioClient().calls(sid).update(params);
    return true;
  } catch {
    return false;
  }
}

module.exports = { guard, base, reply, text, json, docName, listName, sync, readState, writeState, updateState, callerParticipant, updateCall };
