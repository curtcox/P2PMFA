import { getPair, historyFor } from '../store.js';
import { relationGuide } from '../relations.js';
import { back, formatDate, h, link, mount, trustBadge } from '../ui.js';
import { getOffice, staffLine } from './office.js';

export async function pairViewScreen(id) {
  const pair = await getPair(id);
  if (!pair) return mount('Not found', back(), h('h1', {}, 'That pair is not on this device'), link('Go to the start', '#/', 'primary'));
  const history = (await historyFor(id)).sort((a, b) => b.at - a.at);
  const lastDrill = history.find((x) => x.drill);
  const guide = relationGuide(pair);
  const office = await getOffice();
  mount(pair.name,
    back(),
    h('h1', { testid: 'pair-title' }, pair.name),
    h('p', {}, trustBadge(pair.trust, pair.vouchedBy)),
    office && staffLine(office, id),
    guide && h('section', { class: 'sharing-feature', testid: 'relation-guide' },
      h('h2', {}, guide.title), ...guide.lines.map((line) => h('p', {}, line)),
      guide.action && link(guide.action.label, guide.action.href, '', 'relation-action')),
    pair.trust === 'remote' && link('Ask a trusted person to vouch for this remote pair', `#/p/${id}/vouch`, '', 'go-vouch'),
    h('h2', {}, 'Who made contact?'),
    h('div', { class: 'actions' },
      link(`${pair.name} called or messaged me: check them`, `#/p/${id}/check`, 'primary', 'go-check'),
      link(`I called or messaged ${pair.name}: show my words`, `#/p/${id}/mine`, '', 'go-mine')),
    h('h2', {}, 'Money, a code, or "come and get me"?'),
    h('div', { class: 'actions' },
      link('They are asking for something: ask the special question', `#/p/${id}/ask`, 'primary', 'go-ask'),
      link('They gave me two words to answer', `#/p/${id}/answer`, '', 'go-answer'),
      link('Answer a shared-link check', `#/p/${id}/answer-link`, '', 'go-answer-link'),
      link('Check who sent a shared document', '#/check', '', 'go-link-check'),
      link('Private questions (extra check)', `#/p/${id}/prompts`, '', 'go-prompts')),
    link(`Ask ${pair.name} to call back`, `#/p/${id}/callback`, '', 'go-callback'),
    link(`Read saved alerts from ${pair.name}`, `#/p/${id}/inbox`, '', 'go-inbox'),
    link(`Check for new alerts from ${pair.name}`, `#/p/${id}/receive`, '', 'go-receive'),
    link(`Ask or answer a signed check with ${pair.name}`, `#/p/${id}/signed-check`, '', 'go-signed-check'),
    link('Set up optional online alerts', `#/p/${id}/alerts`, '', 'go-alerts'),
    link('Set up signed side-channel checks', `#/p/${id}/presence-setup`, '', 'go-presence-setup'),
    h('h2', {}, 'Practice'),
    h('p', { class: 'note' }, lastDrill ? `Last practice: ${formatDate(lastDrill.at)}.` : 'You have not practised with them yet. A short practice each month makes it easy when it matters.'),
    h('div', { class: 'actions' },
      link('Practise checking them', `#/p/${id}/check?drill`, '', 'drill-check'),
      link('Practise the special question', `#/p/${id}/ask?drill`, '', 'drill-ask'),
      link('Details, refresh, delete', `#/p/${id}/details`, 'quiet', 'go-details')));
}
