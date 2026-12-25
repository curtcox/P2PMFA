/** Read-only review of a dedicated encrypted browser-reminder job. Never writes definitions. */
import { createProviderHttp } from './http.js';
import { cronlyBinding, verifyQuote } from './cronly.js';
import { toBase64Url, utf8 } from '../core/bytes.js';
import { SERVICES, audience as host } from '../services.js';

export const REMINDER_CAP = 10000; // One cent, per quoted Cronly scheduling/execution operation.
const NAME = /^[a-z0-9-]{1,64}$/;
// The pinned Cronly definition fingerprint: recursively sorted JSON, SHA-256, base64url. Cronly adds
// today's highest run price when a job is read. That is a price, not part of the definition.
export async function reminderDefinitionHash({ max_run_microdollars: _price, ...job }, action) {
  const canonical = value => Array.isArray(value) ? `[${value.map(canonical).join(',')}]` : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}` : JSON.stringify(value);
  return toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(canonical({ job, action })))));
}
export function reminderDefinitions(job) {
  if (typeof job !== 'string' || !NAME.test(job)) throw new Error('Use a Cronly job name with lowercase letters, numbers and hyphens.');
  return {
    action: { type: 'http', method: 'POST', url: `${SERVICES.subetha}/`,
      headers: { Authorization: `{{dba.${host('subetha')}}}`, 'Content-Type': 'application/json' },
      body: '{{input.subetha_message}}', timeout_seconds: 10, follow_redirects: false, success_status: [[200, 200]] },
    job: { action: job, cron: null, timezone: 'UTC', overlap: 'skip', missed: 'skip', retries: 0, enabled: true, budget: { month: 10000 } },
  };
}

export function cronlyReminderGrants(job) {
  reminderDefinitions(job);
  return [
    { audience: host('cronly'), actions: ['cronly:account:read'], limits: { spend_usd_per_month: 0.10 } },
    { audience: host('cronly'), actions: ['cronly:read'], resources: [`job:${job}`, `action:${job}`], limits: { spend_usd_per_month: 0.10 } },
    { audience: host('cronly'), actions: ['cronly:run'], resources: [`job:${job}`], limits: { spend_usd_per_month: 0.10 } },
  ];
}

export function verifyReminderDefinitions(job, jobReply, actionReply) {
  const template = reminderDefinitions(job), j = jobReply?.value, a = actionReply?.value;
  const allowedJob = ['action', 'cron', 'timezone', 'overlap', 'missed', 'retries', 'enabled', 'budget', 'max_run_microdollars', 'creator_key_id'];
  if (jobReply?.name !== job || actionReply?.name !== job || !j || !a ||
      Object.keys(j).some(k => !allowedJob.includes(k)) ||
      Object.entries(template.job).some(([key, value]) => key !== 'budget' && j[key] !== value) ||
      !Number.isSafeInteger(j.budget?.month) || j.budget.month < 0 || j.budget.month > REMINDER_CAP ||
      Object.keys(j.budget).some(k => !['day', 'month'].includes(k)) ||
      j.budget.day !== undefined && (!Number.isSafeInteger(j.budget.day) || j.budget.day < 0 || j.budget.day > REMINDER_CAP) ||
      Object.keys(a).sort().join(',') !== Object.keys(template.action).sort().join(',') ||
      Object.entries(template.action).some(([key, value]) => {
        if (key === 'headers') return !a.headers || Object.keys(a.headers).length !== 2 ||
          Object.entries(value).some(([name, text]) => a.headers[name] !== text);
        return JSON.stringify(a[key]) !== JSON.stringify(value);
      })) throw new Error('This Cronly job needs the dedicated encrypted reminder settings shown here.');
  return Object.freeze({ job });
}

export function verifyReminderFee(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > REMINDER_CAP) throw new Error('The Cronly price is missing or above one cent.');
  return value;
}

export function createCronlySetup(job, options) {
  reminderDefinitions(job);
  const request = createProviderHttp('cronly', options), binding = cronlyBinding({ job, maxLimitMicrodollars: REMINDER_CAP });
  return Object.freeze({
    async identity(account, { signal }) {
      const value = await request('/api/dba/summary', { signal });
      if (value?.site !== host('cronly') || typeof value.account !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value.account) ||
          value.status !== 'active' || account && value.account !== account) throw new Error('The Cronly account was not confirmed or changed.');
      return value.account;
    },
    async check({ signal }) {
      const j = await request(`/api/jobs/${job}`, { signal });
      const a = await request(`/api/actions/${job}`, { signal });
      verifyReminderDefinitions(job, j, a);
      return Object.freeze({ job, definitionHash: await reminderDefinitionHash(j.value, a.value) });
    },
    async quote({ at, input }, { signal, definitionHash }) {
      const value = await request(`/api/jobs/${job}/once?dry_run=1`, { method: 'POST', body: { at, input }, signal });
      if (definitionHash && value?.definition_hash !== definitionHash) throw new Error('The Cronly definition changed. Review a fresh reminder price.');
      return Object.freeze({ ...verifyQuote(value, binding), schedulingFeeMicrodollars: verifyReminderFee(value?.quote_microdollars) });
    },
    async quoteCancellation(onceId, { signal }) {
      if (typeof onceId !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(onceId)) throw new Error('Invalid saved reminder receipt.');
      const value = await request(`/api/jobs/${job}/once/${onceId}?dry_run=1`, { method: 'DELETE', signal });
      return verifyReminderFee(value?.quote_microdollars);
    },
  });
}
