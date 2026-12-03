/** Cronly S2 one-shot reminder adapter. Scheduling or cancelling never alters a DBA wait. */
import { utf8 } from '../core/bytes.js';
import { createProviderHttp } from './http.js';

const JOB = /^[a-z0-9](?:[a-z0-9_-]{0,62}[a-z0-9])?$/;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const TOKEN = /^[A-Za-z0-9._:-]{1,128}$/;
const HASH = /^[A-Za-z0-9._:-]{8,128}$/;
const ISO_UTC = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{3}))?Z$/;
const STATES = ['scheduled', 'dispatching', 'dispatched', 'cancelled', 'refused', 'needs_attention'];
const MAX_CAP = 10_000_000;

/** The pinned service assigns one run at dispatch; its terminal states never re-arm. */
export function verifyReminderProgress(previous, next) {
  const started = ['dispatching', 'dispatched', 'refused', 'needs_attention'].includes(next.state);
  if (!STATES.includes(next.state) || (started
    ? typeof next.runId !== 'string' || !/^[A-Za-z0-9._:-]{1,512}$/.test(next.runId)
    : next.runId !== null) ||
      previous.runId != null && next.runId !== previous.runId ||
      previous.state === 'dispatching' && ['scheduled', 'cancelled'].includes(next.state) ||
      ['dispatched', 'cancelled', 'refused', 'needs_attention'].includes(previous.state) && next.state !== previous.state) {
    throw new Error('Cronly receipt does not match the saved reminder progress');
  }
}

export function cronlyBinding({ job, maxLimitMicrodollars = 1_000_000, maxOperationMicrodollars } = {}) {
  if (typeof job !== 'string' || !JOB.test(job) ||
      !Number.isSafeInteger(maxLimitMicrodollars) || maxLimitMicrodollars < 0 || maxLimitMicrodollars > MAX_CAP ||
      maxOperationMicrodollars !== undefined && (!Number.isSafeInteger(maxOperationMicrodollars) || maxOperationMicrodollars < 0 || maxOperationMicrodollars > MAX_CAP)) {
    throw new Error('Invalid Cronly job or price limit');
  }
  return Object.freeze({ provider: 'cronly', job, maxLimitMicrodollars, ...(maxOperationMicrodollars === undefined ? {} : { maxOperationMicrodollars }) });
}

function verifyCost(value, binding) {
  if (binding.maxOperationMicrodollars !== undefined && (!Number.isSafeInteger(value?.cost_microdollars) || value.cost_microdollars < 0 ||
      value.cost_microdollars > binding.maxOperationMicrodollars)) throw new Error('Cronly operation charge was not confirmed within the reviewed limit.');
  return value;
}

function parseUtc(at) {
  const m = typeof at === 'string' && ISO_UTC.exec(at);
  if (!m) throw new Error('Invalid Cronly schedule time');
  const ms = Date.parse(at);
  const d = new Date(ms);
  if (!Number.isFinite(ms) || d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() + 1 !== Number(m[2]) ||
      d.getUTCDate() !== Number(m[3]) || d.getUTCHours() !== Number(m[4]) || d.getUTCMinutes() !== Number(m[5]) ||
      d.getUTCSeconds() !== Number(m[6])) throw new Error('Invalid Cronly schedule time');
  return ms;
}

function cleanInput(input) {
  if (input === undefined) return {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid Cronly input');
  const serialized = JSON.stringify(input);
  const limit = Object.keys(input).join(',') === 'subetha_message' && typeof input.subetha_message === 'string' ? 2048 : 512;
  if (typeof serialized !== 'string' || utf8(serialized).length > limit) throw new Error('Invalid Cronly input');
  return JSON.parse(serialized);
}

function validId(id) {
  if (typeof id !== 'string' || !TOKEN.test(id) || id === '.' || id.includes('..')) throw new Error('Invalid Cronly reminder id');
  return id;
}

export function verifyQuote(value, binding) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      typeof value.definition_hash !== 'string' || !HASH.test(value.definition_hash) ||
      !Number.isSafeInteger(value.execution_quote_microdollars) || value.execution_quote_microdollars < 0) {
    throw new Error('Invalid Cronly quote');
  }
  if (value.execution_quote_microdollars > binding.maxLimitMicrodollars) throw new Error('Cronly quote exceeds the price limit');
  return Object.freeze({ definitionHash: value.definition_hash, executionQuoteMicrodollars: value.execution_quote_microdollars });
}

export function verifyOnce(value, binding, expected = {}) {
  const once = value?.once;
  if (!once || typeof once !== 'object' || Array.isArray(once)) throw new Error('Invalid Cronly reminder reply');
  validId(once.id);
  if (expected.onceId && once.id !== expected.onceId) throw new Error('Cronly receipt does not match this reminder');
  if (once.job !== undefined && once.job !== binding.job) throw new Error('Cronly receipt does not match this reminder');
  if (typeof once.definition_hash !== 'string' || !HASH.test(once.definition_hash) ||
      expected.definitionHash && once.definition_hash !== expected.definitionHash) {
    throw new Error('Cronly receipt does not match this reminder');
  }
  // The service returns UTC epoch milliseconds, not the ISO string sent in the request.
  if (!Number.isSafeInteger(once.at) || once.at < 0 || once.at > 8640000000000000 ||
      expected.atMs !== undefined && once.at !== expected.atMs ||
      !Number.isSafeInteger(once.execution_limit_microdollars) || once.execution_limit_microdollars < 0 ||
      once.execution_limit_microdollars > binding.maxLimitMicrodollars ||
      expected.executionLimitMicrodollars !== undefined && once.execution_limit_microdollars !== expected.executionLimitMicrodollars) {
    throw new Error('Cronly receipt does not match this reminder');
  }
  if (!STATES.includes(once.state)) throw new Error('Invalid Cronly reminder state');
  verifyReminderProgress(expected, { state: once.state, runId: once.run_id ?? null });
  return Object.freeze({
    onceId: once.id,
    state: once.state,
    at: new Date(once.at).toISOString(),
    runId: once.run_id ?? null,
  });
}

function scheduleRequest({ operationId, at, input, definitionHash, executionLimitMicrodollars } = {}, binding) {
  if (typeof operationId !== 'string' || !UUID.test(operationId) ||
      typeof definitionHash !== 'string' || !HASH.test(definitionHash) ||
      !Number.isSafeInteger(executionLimitMicrodollars) || executionLimitMicrodollars < 0 ||
      executionLimitMicrodollars > binding.maxLimitMicrodollars) {
    throw new Error('Invalid Cronly schedule request');
  }
  const expected = { atMs: parseUtc(at), definitionHash, executionLimitMicrodollars };
  const body = { at, input: cleanInput(input), definition_hash: definitionHash, execution_limit_microdollars: executionLimitMicrodollars };
  return { operationId, expected, body };
}

export function createCronlyAdapter(config, options) {
  const binding = cronlyBinding(config), request = createProviderHttp('cronly', options);
  const oncePath = `/api/jobs/${binding.job}/once`;
  return Object.freeze({
    binding,
    async quote({ at, input } = {}, { signal }) {
      parseUtc(at);
      const body = { at, input: cleanInput(input) };
      return verifyQuote(await request(`${oncePath}?dry_run=1`, { method: 'POST', body, signal }), binding);
    },
    async schedule(input, { signal }) {
      const { operationId, body, expected } = scheduleRequest(input, binding);
      const created = verifyOnce(verifyCost(await request(oncePath, { method: 'POST', body, idempotencyKey: operationId, signal }), binding), binding, expected);
      // Read back independently; a matching POST echo alone is not our persisted receipt.
      const stored = verifyOnce(await request(`${oncePath}/${created.onceId}`, { signal }), binding, { ...expected, onceId: created.onceId, state: created.state, runId: created.runId });
      return Object.freeze({ outcome: stored.state, ...stored });
    },
    async reconcile(input, { signal }) {
      const { operationId, body, expected } = scheduleRequest(input, binding);
      // A keyed dry run checks the original intent (including input) without creating,
      // re-arming or cancelling a reminder. Never fall back to a scheduling POST.
      const value = await request(`${oncePath}?dry_run=1`, { method: 'POST', body, idempotencyKey: operationId, signal });
      if (!Object.hasOwn(value ?? {}, 'once')) {
        verifyQuote(value, binding);
        return Object.freeze({ outcome: 'unknown' });
      }
      const found = verifyOnce(value, binding, expected);
      const valueStored = await request(`${oncePath}/${found.onceId}`, { signal, allowNotFound: true });
      if (valueStored === null) return Object.freeze({ outcome: 'unknown' });
      const stored = verifyOnce(valueStored, binding, { ...expected, onceId: found.onceId, state: found.state, runId: found.runId });
      return Object.freeze({ outcome: stored.state, ...stored });
    },
    async status(onceId, { signal, expected = {} }) {
      validId(onceId);
      expected = { ...expected, onceId };
      const value = await request(`${oncePath}/${onceId}`, { signal, allowNotFound: true });
      // Absence from a status read never proves an earlier attempt did not run.
      if (value === null) return Object.freeze({ outcome: 'unknown', onceId });
      return Object.freeze({ outcome: 'found', ...verifyOnce(value, binding, expected) });
    },
    async cancel(onceId, { signal, expected: original = {} }) {
      validId(onceId);
      original = { ...original, onceId };
      // Pin the existing immutable receipt before requesting a change. A DELETE echo
      // and readback must describe the same reminder, not merely a cancelled id.
      const current = await request(`${oncePath}/${onceId}`, { signal });
      verifyOnce(current, binding, original);
      if (!['scheduled', 'cancelled'].includes(current.once.state)) throw new Error('Cronly cancellation is not confirmed; dispatch may have started.');
      const expected = { onceId, definitionHash: current.once.definition_hash, atMs: current.once.at,
        executionLimitMicrodollars: current.once.execution_limit_microdollars };
      const cancelled = verifyOnce(verifyCost(await request(`${oncePath}/${onceId}`, { method: 'DELETE', signal }), binding), binding, expected);
      const stored = verifyOnce(await request(`${oncePath}/${onceId}`, { signal }), binding, expected);
      if (cancelled.state !== 'cancelled' || stored.state !== 'cancelled') throw new Error('Cronly cancellation is not confirmed');
      return Object.freeze({ outcome: 'cancelled', ...stored });
    },
  });
}
