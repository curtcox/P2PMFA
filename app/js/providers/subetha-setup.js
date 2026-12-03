/** Read-only checks for a dedicated private browser-poll topic. No policy is changed here. */
import { createProviderHttp } from './http.js';
import { subethaBinding } from './subetha.js';

export const ACCOUNT_ID = /^acct_[0-9A-HJKMNP-TV-Z]{26}$/;
export const RECEIPT_ID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

export function subscriptionBinding({ topic, actorHandle, purpose, readerAccountId = null, topology, peerAccountId }) {
  const binding = subethaBinding({ topic, actorHandle, topology });
  if (topology === 'receiver-inbox') {
    if (!['send', 'receive'].includes(purpose) || !ACCOUNT_ID.test(peerAccountId) ||
        (topic.split('/')[0] === `@${actorHandle}`) !== (purpose === 'receive')) throw new Error('Check the receiving inbox owner and paired account.');
    return Object.freeze({ ...binding, purpose, readerAccountId: null, peerAccountId });
  }
  if (!['send', 'receive'].includes(purpose) ||
      purpose === 'send' && (topic.split('/')[0] !== `@${actorHandle}` || !ACCOUNT_ID.test(readerAccountId)) ||
      purpose === 'receive' && (topic.split('/')[0] === `@${actorHandle}` || readerAccountId !== null)) {
    throw new Error('Check the alert account and topic with your paired person.');
  }
  return Object.freeze({ ...binding, purpose, readerAccountId });
}

export function verifyPrivateTopic(value, binding) {
  const p = value?.policy;
  const inbox = binding.topology === 'receiver-inbox';
  const peer = inbox ? binding.peerAccountId : binding.readerAccountId;
  const allowed = inbox ? ['poll', 'webpush'] : ['poll'];
  if (value?.name !== binding.topic || !ACCOUNT_ID.test(value?.owner) || !p || Array.isArray(p) ||
      p.public_read !== false || p.public_publish === true || p.paused === true ||
      !Array.isArray(p.allowed_readers) || p.allowed_readers.length !== 1 || p.allowed_readers[0] !== peer ||
      (inbox ? !Array.isArray(p.allowed_publishers) || p.allowed_publishers.length !== 1 || p.allowed_publishers[0] !== peer
        : p.allowed_publishers !== undefined && (!Array.isArray(p.allowed_publishers) || p.allowed_publishers.length)) ||
      p.email_senders !== undefined && (!Array.isArray(p.email_senders) || p.email_senders.length) ||
      JSON.stringify(p.allow_transports) !== JSON.stringify(allowed) ||
      p.deny_transports !== undefined && (!Array.isArray(p.deny_transports) || allowed.some(transport => p.deny_transports.includes(transport))) ||
      p.retention_s !== 600 || !Number.isSafeInteger(p.max_cost_per_message_micros) ||
      p.max_cost_per_message_micros < 0 || p.max_cost_per_message_micros > 10000) {
    throw new Error('This topic needs private, poll-only settings for this one reader.');
  }
  return Object.freeze({ topic: value.name, owner: value.owner });
}

export function createSubethaSetup(config, options) {
  const binding = subscriptionBinding(config), request = createProviderHttp('subetha', options);
  return Object.freeze({
    binding,
    async identity({ signal }) {
      if ((await request('/v1/whoami', { signal }))?.handle !== binding.actorHandle) throw new Error('The SubEtha account changed');
    },
    async check({ signal }) {
      await this.identity({ signal });
      if ((binding.topology === 'receiver-inbox') !== (binding.purpose === 'receive')) throw new Error('Only the topic owner can check its private settings.');
      return verifyPrivateTopic(await request(`/v1/topics/${encodeURIComponent(binding.topic)}`, { signal }), binding);
    },
  });
}
