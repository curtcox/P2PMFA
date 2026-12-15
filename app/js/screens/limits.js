import { SERVICES } from '../services.js';
import { LIMIT_CHOICES, LIMIT_STEPS, GUIDE_SOURCES } from '../safety-guides.js';
import { getSetting, setSetting } from '../store.js';
import { back, button, formatDate, go, h, link, mount, note } from '../ui.js';

export async function limitsScreen(index) {
  const saved = (await getSetting('limitsCheckup')) || {};
  const step = LIMIT_STEPS[index];
  if (!step) return overview(saved);
  const status = saved[step.id];
  const error = h('p', { role: 'alert' });
  let busy = false;
  const choose = async (choice) => {
    if (busy) return;
    busy = true;
    try {
      const latest = (await getSetting('limitsCheckup')) || {};
      await setSetting('limitsCheckup', { ...latest, [step.id]: { choice, at: Date.now() } });
      go(index + 1 < LIMIT_STEPS.length ? `#/limits/${index + 1}` : '#/limits');
    } catch {
      busy = false;
      error.textContent = 'Your choice was not saved. Please try again.';
    }
  };
  mount('Limits checkup', back('#/limits'),
    h('p', { class: 'step' }, `Step ${index + 1} of ${LIMIT_STEPS.length}`),
    h('h1', { testid: 'limits-title' }, step.title), h('p', {}, step.text),
    note('Nothing here changes your accounts. Make changes with the provider, then record what you did.'),
    status && note(`Last choice: ${LIMIT_CHOICES[status.choice]}. ${formatDate(status.at)}.`),
    ...Object.entries(LIMIT_CHOICES).map(([key, label]) => button(label, () => choose(key), key === 'done' ? 'primary' : '', `limits-${key}`)),
    error, link('Leave this for later', '#/limits', 'quiet'));
}

function overview(saved) {
  const asked = LIMIT_STEPS.filter((s) => saved[s.id]?.choice === 'ask').length;
  const reviewed = LIMIT_STEPS.filter((s) => saved[s.id]).length;
  mount('Limits checkup', back(), h('h1', {}, 'Limits checkup'),
    h('p', {}, 'Plan this on a quiet day. Choose someone you trust to help if you want.'),
    note('This app cannot set a bank limit, stop a payment, or check what your provider changed. Your choices stay on this device.'),
    h('p', { testid: 'limits-progress' }, `${reviewed} of ${LIMIT_STEPS.length} topics reviewed. ${asked} still to ask about.`),
    h('ul', { class: 'pairs' }, ...LIMIT_STEPS.map((s, i) => h('li', {},
      h('a', { href: `#/limits/${i}`, class: 'pair-link', testid: `limits-step-${i}` },
        h('strong', {}, s.title), h('small', {}, saved[s.id] ? `${LIMIT_CHOICES[saved[s.id].choice]} · ${formatDate(saved[s.id].at)}` : 'Not reviewed yet'))))),
    note('Review these choices again when your phone, bank or needs change. No reminder or sharing is turned on.'),
    h('h2', {}, 'Read more (opens a website)'),
    ...GUIDE_SOURCES.slice(2).map(([label, href]) => h('p', {}, h('a', { href, rel: 'noreferrer noopener', target: '_blank' }, label))),
    link('Print the checklist', `${SERVICES.site}/procedures/limits-checkup.html`));
}
