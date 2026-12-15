/**
 * A5 relationship-knowledge prompts: private single-use question cues stored only on this device.
 * Supplementary check only — never the sole gate for money, codes or passwords.
 */
import { addHistory, getPair, putPair } from '../store.js';
import { back, button, formatDate, h, link, mount, note } from '../ui.js';
import { missingPairScreen } from './not-found.js';

const MAX_PROMPTS = 50;
const MAX_TEXT = 160;

const COACH_TIPS = [
  'Ask about something recent (the last few weeks), not a fact from years ago.',
  'Pick something never posted on social media, in public photos or in any online record.',
  'Everyday moments work best: a meal you shared, a small mix-up or a private joke.',
  'People forget details. A wrong answer means use another check, never an accusation.',
];

export async function promptsScreen(pairId) {
  const pair = await getPair(pairId);
  if (!pair) return missingPairScreen();
  const prompts = Array.isArray(pair.prompts) ? pair.prompts : [];
  const unused = prompts.filter((p) => !p.usedAt);
  const used = prompts.filter((p) => p.usedAt);
  let index = 0;

  const error = h('p', { class: 'error', role: 'alert', testid: 'prompt-error' });
  const stage = h('div', { testid: 'prompt-stage' });
  const listWrap = h('div', { testid: 'prompt-list' });

  const savePrompts = async (next) => {
    await putPair({ ...pair, prompts: next });
    return promptsScreen(pairId);
  };

  const renderStage = () => {
    if (!unused.length) {
      stage.replaceChildren(h('p', { class: 'note' }, `No unused private questions saved for ${pair.name} yet. Add one below, or use the tips to improvise one.`));
      return;
    }
    const current = unused[index % unused.length];
    const markAndResult = (result) => async () => {
      const next = prompts.map((p) => (p.id === current.id ? { ...p, usedAt: Date.now() } : p));
      await putPair({ ...pair, prompts: next });
      await addHistory({ pairId: pair.id, kind: 'prompt', result, drill: false });
      showResult(pair, result);
    };
    stage.replaceChildren(
      h('p', { class: 'label' }, `Suggested question for ${pair.name} (single use):`),
      h('p', { class: 'banner', testid: 'suggested-prompt' }, current.text),
      h('div', { class: 'actions' },
        button('Their answer sounded right', markAndResult('verified'), 'primary', 'prompt-right'),
        button('Different or unsure answer', markAndResult('failed'), '', 'prompt-wrong'),
        unused.length > 1 && button('Show a different question', () => { index += 1; renderStage(); }, 'quiet', 'prompt-skip')));
  };

  const input = h('input', {
    type: 'text', maxlength: String(MAX_TEXT), testid: 'prompt-input',
    placeholder: 'e.g. What did we forget to bring on our lake trip?',
    'aria-label': 'Write a short question cue (do not include the answer)',
  });
  const add = async () => {
    error.textContent = '';
    const text = input.value.trim().slice(0, MAX_TEXT);
    if (!text) return input.focus();
    if (prompts.length >= MAX_PROMPTS) {
      error.textContent = 'You already have 50 saved questions for this person. Remove an old one first.';
      return;
    }
    addBtn.disabled = true;
    try {
      const next = [...prompts, { id: crypto.randomUUID(), text, created: Date.now(), usedAt: null }];
      await savePrompts(next);
    } catch {
      addBtn.disabled = false;
      error.textContent = 'Could not save that question. Please try again.';
    }
  };
  const addBtn = button('Save question', add, 'primary', 'prompt-add');
  input.addEventListener('keydown', (e) => e.key === 'Enter' && add());

  const removePrompt = (id) => async () => {
    await savePrompts(prompts.filter((p) => p.id !== id));
  };

  listWrap.replaceChildren(
    prompts.length
      ? h('ul', { class: 'history' }, ...[...unused, ...used].map((p) => h('li', {},
        `${p.text} `,
        h('small', {}, p.usedAt ? `(used ${formatDate(p.usedAt)})` : '(ready)'),
        ' ',
        button('Remove', removePrompt(p.id), 'small quiet', `prompt-remove-${p.id}`))))
      : h('p', { class: 'note' }, 'None saved yet.'));

  renderStage();
  mount('Private questions', back(`#/p/${pair.id}`),
    h('h1', {}, `Private questions for ${pair.name}`),
    note('This is an extra check only. For money, codes or passwords, always check their rotating words or call back too.'),
    stage,
    h('h2', {}, 'Good improvised questions'),
    h('ul', { class: 'rules' }, ...COACH_TIPS.map((tip) => h('li', {}, tip))),
    h('h2', {}, 'Save a private question on this phone'),
    note('Write only the question cue, not the answer. Nothing leaves this device. Each question is used once.'),
    h('label', {}, 'Question cue', input),
    error,
    addBtn,
    h('h2', {}, `Saved questions (${unused.length} ready, ${used.length} used)`),
    listWrap);
}

function showResult(pair, result) {
  if (result === 'verified') {
    mount('Extra check noted', back(`#/p/${pair.id}`),
      h('h1', { testid: 'prompt-result' }, 'Their answer sounded right'),
      h('p', { class: 'big' }, 'That question is now marked used so it will not be reused.'),
      h('p', {}, 'Shared memories are only an extra signal. If anyone is asking for money, a code or a password, still check their rotating words or ask the special question.'),
      h('div', { class: 'actions' },
        link(`Ask ${pair.name} the special question`, `#/p/${pair.id}/ask`, 'primary', 'prompt-to-ask'),
        link('Done', `#/p/${pair.id}`, '', 'done')));
    return;
  }
  mount('Use another check', back(`#/p/${pair.id}`),
    h('h1', { testid: 'prompt-result' }, 'Slow down and use another check'),
    h('p', { class: 'big' }, 'People forget details — a missed answer does not prove anything bad.'),
    h('p', {}, `Use ${pair.name}'s rotating words, or hang up and call them back on the number you already have.`),
    h('div', { class: 'actions' },
      link(`Check ${pair.name}'s rotating words`, `#/p/${pair.id}/check`, 'primary', 'prompt-to-check'),
      link('Slow down: pause this call', '#/slow-down', '', 'prompt-to-slowdown'),
      link('Back', `#/p/${pair.id}`, 'quiet', 'done')));
}
