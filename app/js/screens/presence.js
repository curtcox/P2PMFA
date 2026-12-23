import { failed } from '../problem-log.js';
import { getPair } from '../pairs.js';
import { beginPresenceSetup, inspectPresenceOffer, confirmPresenceSetup } from '../presence-mailbox.js';
import { back, button, h, link, mount, note, onLeave, wordsBlock } from '../ui.js';
import { missingPairScreen } from './not-found.js';

export async function presenceSetupScreen(id) {
  const pair = await getPair(id);
  if (!pair) return missingPairScreen();
  let active = false, candidate = null;
  const own = h('textarea', { readonly: true, rows: 5, testid: 'presence-own' });
  const peer = h('textarea', { rows: 5, maxlength: 600, testid: 'presence-peer', spellcheck: false });
  const comparison = h('div', { testid: 'presence-comparison' });
  const agreed = h('input', { type: 'checkbox', testid: 'presence-agreed' });
  const error = h('p', { role: 'alert' });
  const run = fn => async () => { error.textContent = ''; try { await fn(); } catch (e) { failed('signed check setup', e); if (active) error.textContent = e.message; } };
  active = mount('Signed check setup', back(`#/p/${id}`), h('h1', {}, `Signed checks with ${pair.name}`),
    note('Set up together on a quiet day. Call the number you already have, or meet in person. Check each other’s rotating words first.'),
    link('Check their words', `#/p/${id}/check`),
    note('Each device makes its own signing key. Only the public part is exchanged. Compare the three words on both screens before saving.'),
    note('Saving these keys closes this pair’s existing online routes and background registrations on this device. Set up both online directions again afterwards. Remove old service endpoints in SubEtha to stop their rent.'),
    button('Make my signing offer', run(async () => {
      const result = await beginPresenceSetup(id); if (active) own.value = result.offer;
    }), '', 'presence-start'), h('label', {}, 'Give this offer to your paired person', own),
    h('label', {}, 'Paste the offer from your paired person', peer),
    button('Compare signing words', run(async () => {
      candidate = null;
      const result = await inspectPresenceOffer(id, peer.value);
      if (active) { candidate = result; agreed.checked = false; comparison.replaceChildren(wordsBlock(result.words, 'presence-words')); }
    }), '', 'presence-compare'), comparison,
    h('label', {}, agreed, ' We checked each other by a trusted callback or in person. Both screens show these same three words.'),
    button('Save these signing keys', run(async () => {
      if (!agreed.checked || !candidate) throw new Error('Compare the words together first.');
      await confirmPresenceSetup(id, candidate);
      if (active) comparison.replaceChildren(note('Signing keys saved. Both people must finish this step.'), link('Set up both online directions', `#/p/${id}/alerts`));
      candidate = null; agreed.checked = false;
    }), '', 'presence-save'), error);
  peer.addEventListener('input', () => { candidate = null; agreed.checked = false; comparison.replaceChildren(); });
  onLeave(() => { active = false; candidate = null; peer.value = ''; own.value = ''; });
}
