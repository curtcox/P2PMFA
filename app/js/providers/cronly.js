/** Cronly S2 one-shot reminder adapter. Scheduling or cancelling never alters a DBA wait. */
import { utf8 } from '../core/bytes.js';
import { createProviderHttp } from './http.js';

const JOB = /^[a-z0-9](?:[a-z0-9_-]{0,62}[a-z0-9])?$/;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const TOKEN = /^[A-Za-z0-9._:-]{1,128}$/;
const HASH = /^[A-Za-z0-9._:-]{8,128}$/;
const ISO_UTC = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/;
const STATES = ['scheduled', 'pending', 'dispatched', 'cancelled', 'failed'];
const MAX_CAP = 10_000_000;

export function cronlyBinding({ job, maxLimitMicrodollars = 1_000_000 } = {}) {
  if (typeof job !== 'string' || !JOB.test(job) ||
      !Number.isSafeInteger(maxLimitMicrodollars) || maxLimitMicrodollars < 0 || maxLimitMicrodollars > MAX_CAP) {
    throw new Error('Invalid Cronly job or price limit');
  }
  return Object.freeze({ provider: 'cronly', job, maxLimitMicrodollars });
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
  if (typeof serialized !== 'string' || utf8(serialized).length > 512) throw new Error('Invalid Cronly input');
  return JSON.parse(serialized);
}

function validId(id) {
  if (typeof id !== 'string' || !TOKEN.test(id) || id.includes('..')) throw new Error('Invalid Cronly reminder id');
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
  if (expected.definitionHash && once.definition_hash !== undefined && once.definition_hash !== expected.definitionHash) {
    throw new Error('Cronly receipt does not match this reminder');
  }
  if (expected.atMs !== undefined && once.at !== undefined) {
    const parsed = Date.parse(once.at);
    if (!Number.isFinite(parsed) || parsed !== expected.atMs) throw new Error('Cronly receipt does not match this reminder');
  }
  if (!STATES.includes(once.state)) throw new Error('Invalid Cronly reminder state');
  if (once.run_id !== undefined && once.run_id !== null && (typeof once.run_id !== 'string' || !TOKEN.test(once.run_id))) {
    throw new Error('Invalid Cronly reminder reply');
  }
  return Object.freeze({
    onceId: once.id,
    state: once.state,
    at: typeof once.at === 'string' ? once.at : expected.at ?? null,
    runId: once.run_id ?? null,
  });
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
    async schedule({ operationId, at, input, definitionHash, executionLimitMicrodollars } = {}, { signal }) {
      if (typeof operationId !== 'string' || !UUID.test(operationId) ||
          typeof definitionHash !== 'string' || !HASH.test(definitionHash) ||
          !Number.isSafeInteger(executionLimitMicrodollars) || executionLimitMicrodollars < 0 ||
          executionLimitMicrodollars > binding.maxLimitMicrodollars) {
        throw new Error('Invalid Cronly schedule request');
      }
      const atMs = parseUtc(at);
      const body = { at, input: cleanInput(input), definition_hash: definitionHash, execution_limit_microdollars: executionLimitMicrodollars };
      const created = verifyOnce(await request(oncePath, { method: 'POST', body, idempotencyKey: operationId, signal }), binding, { at, atMs, definitionHash });
      // Read back independently; a matching POST echo alone is not our persisted receipt.
      const stored = verifyOnce(await request(`${oncePath}/${created.onceId}`, { signal }), binding, { onceId: created.onceId, at, atMs, definitionHash });
      return Object.freeze({ outcome: stored.state === 'cancelled' ? 'cancelled' : 'scheduled', ...stored });
    },
    async status(onceId, { signal }) {
      validId(onceId);
      const value = await request(`${oncePath}/${onceId}`, { signal, allowNotFound: true });
      // Absence from a status read never proves an earlier attempt did not run.
      if (value === null) return Object.freeze({ outcome: 'unknown', onceId });
      return Object.freeze({ outcome: 'found', ...verifyOnce(value, binding, { onceId }) });
    },
    async cancel(onceId, { signal }) {
      validId(onceId);
      const cancelled = verifyOnce(await request(`${oncePath}/${onceId}`, { method: 'DELETE', signal }), binding, { onceId });
      const stored = verifyOnce(await request(`${oncePath}/${onceId}`, { signal }), binding, { onceId });
      if (cancelled.state !== 'cancelled' || stored.state !== 'cancelled') throw new Error('Cronly cancellation is not confirmed');
      return Object.freeze({ outcome: 'cancelled', ...stored });
    },
  });
}
