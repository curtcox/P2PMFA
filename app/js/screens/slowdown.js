/**
 * Offline S2 slow-down screen: one-tap script, local 10-minute reminder timer and checklist.
 * Sends nothing automatically; an optional callback needs a separate, explicit action.
 */
import { getSetting, listPairs, setSetting } from '../store.js';
import { back, button, h, link, mount, note, onLeave } from '../ui.js';

const PAUSE_MS = 10 * 60 * 1000;

function remainingText(until) {
  if (!until) return 'Pause ended on this phone. Take all the time you need.';
  const left = until - Date.now();
  if (left <= 0) return 'Your 10-minute pause is over. Take all the time you need.';
  const mins = Math.ceil(left / 60_000);
  return `${mins} minute${mins === 1 ? '' : 's'} left in this pause.`;
}

export async function slowDownScreen() {
  const [savedUntil, pairs] = await Promise.all([getSetting('slowDownUntil'), listPairs()]);
  let until = typeof savedUntil === 'number' && savedUntil > Date.now() ? savedUntil : Date.now() + PAUSE_MS;
  if (until !== savedUntil) await setSetting('slowDownUntil', until).catch(() => {});

  const timerText = h('p', { class: 'big', role: 'status', testid: 'slow-down-timer' });
  const draw = () => { timerText.textContent = remainingText(until); };
  draw();

  const restart = button('Start another 10-minute pause', async () => {
    until = Date.now() + PAUSE_MS;
    draw();
    await setSetting('slowDownUntil', until).catch(() => {});
  }, '', 'slow-down-restart');

  const end = button('End this pause', async () => {
    until = null;
    draw();
    await setSetting('slowDownUntil', null).catch(() => {});
  }, 'quiet', 'slow-down-end');

  const pairLinks = pairs.length ? [
    h('h2', {}, 'Check someone you paired with'),
    h('div', { class: 'actions' }, ...pairs.map((p) => link(`Check ${p.name}`, `#/p/${p.id}/check`, '', `slow-down-pair-${p.name}`))),
    h('h2', {}, 'Ask a trusted person to call back'),
    note('Optional online alerts need a route you already practised together. Opening the next page sends nothing.'),
    h('div', { class: 'actions' }, ...pairs.map(p => link(`Ask ${p.name} to call back`, `#/p/${p.id}/callback`, '', `slow-down-callback-${p.id}`))),
  ] : [];

  const shown = mount('Slow down', back(),
    h('h1', { testid: 'slow-down-heading' }, 'Slow down'),
    h('p', { class: 'banner', testid: 'slow-down-script' },
      'Say this out loud: "I always hang up and check first. That is my rule. I will call you back."'),
    timerText,
    note('This is a reminder timer on this phone. No one is alerted automatically, and this app cannot pause a bank payment. Call someone you trust on a number you already have.'),
    h('h2', {}, 'What to do right now'),
    h('ol', { class: 'rules' },
      h('li', {}, 'Hang up, or step away from the message. A real emergency will still be real in ten minutes.'),
      h('li', {}, 'Do not send money, gift cards, crypto, or one-time codes while you wait.'),
      h('li', {}, 'Call back on a number you already had (on your card, statement, or contacts), never one just given to you.'),
      h('li', {}, 'Tell someone you trust what happened. If anyone asked you to keep this secret, that is a reason to tell someone.')),
    ...pairLinks,
    h('div', { class: 'actions' },
      link('I may have already paid or shared something: get help now', '#/response', 'primary', 'slow-down-response'),
      restart, end,
      link('Set up a separate practice reminder', '#/reminders', '', 'slow-down-reminders'),
      link('Back to the start', '#/', 'quiet')));

  if (shown) {
    const interval = setInterval(draw, 5000);
    onLeave(() => clearInterval(interval));
  }
}
