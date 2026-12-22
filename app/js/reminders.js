/** Explicit Cronly reminder session. DBA holds all credentials; this module holds none. */
import { audience, audiences } from './services.js';
import { FEATURES } from './disclosures.js';
import { sharing } from './sharing.js';
import { openDbaFrame } from './providers/dba-frame.js';
import { createCronlyAdapter } from './providers/cronly.js';
import { createCronlySetup, cronlyReminderGrants, reminderDefinitions, REMINDER_CAP } from './providers/cronly-setup.js';
import { stopAlertConnections } from './background-alerts.js';
import { prepareReminder, saveReminderQuote, claimReminder, finishReminder, listReminders } from './reminder-storage.js';

/** The job and action to enter in Cronly, as text. Throws when the job name cannot be used. */
export const reminderSettings = job => JSON.stringify(reminderDefinitions(job), null, 2);

let session = null;
export function disconnectReminders() { session?.controller.abort(); session?.frame.disconnect(); session = null; }
sharing.subscribe(state => { if (session && (state.stopped || state.revision !== session.revision)) disconnectReminders(); });
globalThis.window?.addEventListener('pagehide', disconnectReminders);
globalThis.document?.addEventListener('visibilitychange', () => { if (document.hidden) disconnectReminders(); });

export async function connectReminders(job, container, { revision, signal }) {
  const grants = cronlyReminderGrants(job);
  sharing.allow(FEATURES.reminders, 'own-account', revision);
  disconnectReminders();
  await stopAlertConnections();
  signal.throwIfAborted();
  const controller = new AbortController();
  const frame = await sharing.run(FEATURES.reminders, ({ signal: consent }) => openDbaFrame(container, grants,
    { audience: audience('cronly'), signal: AbortSignal.any([signal, controller.signal, consent]), validateConnection: connection => {
      if (JSON.stringify(connection.audiences) !== audiences('cronly') || connection.grants?.length !== grants.length) return false;
      return grants.every((g, i) => {
        const received = connection.grants[i];
        return JSON.stringify(received.actions) === JSON.stringify(g.actions) && JSON.stringify(received.resources) === JSON.stringify(g.resources) &&
          Number.isFinite(received.limits?.spend_usd_per_month) && received.limits.spend_usd_per_month >= 0 && received.limits.spend_usd_per_month <= 0.10;
      });
    } }));
  const options = { feature: FEATURES.reminders, signedTransport: (url, init) => frame.request(url, init) };
  const setup = createCronlySetup(job, options);
  try {
    const account = await setup.identity(null, { signal });
    await setup.check({ signal });
    signal.throwIfAborted();
    if (document.hidden || sharing.state().revision !== revision) throw new Error('Setup stopped. Open reminders and sign in again.');
    session = { job, account, frame, controller, setup, revision, adapter: createCronlyAdapter({ job, maxLimitMicrodollars: REMINDER_CAP, maxOperationMicrodollars: REMINDER_CAP }, options), cancellation: new Map() };
    return { account, job };
  } catch (error) { controller.abort(); frame.disconnect(); throw error; }
}
async function current(signal) {
  signal.throwIfAborted();
  const s = session;
  if (!s || s.controller.signal.aborted || sharing.state().revision !== s.revision) throw new Error('Sign in to Cronly for this page first.');
  const combined = AbortSignal.any([signal, s.controller.signal]);
  await s.setup.identity(s.account, { signal: combined });
  combined.throwIfAborted();
  return { s, signal: combined, revision: s.revision };
}
export async function quoteReminder(handle, at, { signal }) {
  const ctx = await current(signal);
  const reviewed = await ctx.s.setup.check(ctx);
  const row = await prepareReminder(handle, ctx.s.job, ctx.s.account, at, ctx);
  const quote = await ctx.s.setup.quote(row, { ...ctx, definitionHash: reviewed.definitionHash });
  return saveReminderQuote(row.id, quote, ctx);
}
const expectation = row => ({ definitionHash: row.definitionHash, atMs: Date.parse(row.at), executionLimitMicrodollars: row.executionLimitMicrodollars,
  state: row.receiptState, runId: row.runId });
export async function scheduleReminder(id, { signal }) {
  const ctx = await current(signal);
  await ctx.s.setup.check(ctx);
  const row = await claimReminder(id, 'schedule', ctx.s.account, ctx.s.job, ctx);
  const result = await ctx.s.adapter.schedule(row, ctx);
  return finishReminder(id, row.fence, result, ctx);
}
export async function checkReminder(id, { signal }) {
  const ctx = await current(signal), row = await claimReminder(id, 'check', ctx.s.account, ctx.s.job, ctx);
  const result = row.onceId ? await ctx.s.adapter.status(row.onceId, { ...ctx, expected: expectation(row) }) : await ctx.s.adapter.reconcile(row, ctx);
  return finishReminder(id, row.fence, result, ctx);
}
export async function quoteReminderCancellation(id, { signal }) {
  const ctx = await current(signal), row = (await listReminders()).find(row => row.id === id);
  if (!row?.onceId || row.account !== ctx.s.account || row.job !== ctx.s.job) throw new Error('Check this reminder’s receipt with the matching account and job first.');
  const fee = await ctx.s.setup.quoteCancellation(row.onceId, ctx);
  ctx.s.cancellation.set(id, { fee, at: Date.now() });
  return fee;
}
export async function cancelReminder(id, { signal }) {
  const ctx = await current(signal), review = ctx.s.cancellation.get(id);
  if (!review || Date.now() - review.at > 60000) throw new Error('Review the cancellation price first.');
  ctx.s.cancellation.delete(id);
  const row = await claimReminder(id, 'cancel', ctx.s.account, ctx.s.job, ctx);
  const result = await ctx.s.adapter.cancel(row.onceId, { ...ctx, expected: expectation(row) });
  return finishReminder(id, row.fence, result, ctx);
}
