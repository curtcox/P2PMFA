import { failed } from '../problem-log.js';
import { listPresence } from '../presence-mailbox.js';
import { listPresenceMessages } from '../presence-intents.js';
import { checkProviderPresenceMessage, sendProviderPresence } from '../online-alerts.js';
import { button, h, link, note } from '../ui.js';

const kinds = { money: 'money', secret: 'a secret or a code', pickup: 'a pickup or a ride', other: 'something else' };
export const presenceMessage = (event, name) => event.phase
  ? `${event.practice ? 'PRACTICE. ' : ''}Signed ${event.phase === 'question' ? 'question' : 'answer'} from ${name} about ${kinds[event.kind]}. Read the signed-check list below.`
  : event.practice ? `PRACTICE from ${name}. No real help is being requested.`
    : `${name} asks you to call back on the number you already have. Slow down and use another way to check.`;

/** Transport reconnects and polls remain explicit in the surrounding online-alert screen. */
export function presenceControls(pair, { handle, signal, active, canSend = () => true, onBusyChange = () => {}, compact = false }) {
  const rows = h('div', { testid: 'presence-list' }), status = h('p', { role: 'status' });
  const kind = h('select', { testid: 'presence-kind' }, ...Object.entries(kinds).map(([value, text]) => h('option', { value }, text)));
  const practice = h('input', { type: 'checkbox', checked: true, testid: 'presence-practice' });
  let busy = false, rendered = '', version = 0;
  const setBusy = value => {
    busy = value;
    ask.disabled = busy || !canSend() || signal.aborted;
    rows.querySelectorAll('button').forEach(el => { el.disabled = busy || !canSend() || signal.aborted; });
    kind.disabled = practice.disabled = busy || signal.aborted;
    onBusyChange();
  };
  /** Runs one provider request, then shows what it returned and what is now saved. */
  const run = async (work, describe) => {
    setBusy(true);
    try {
      const result = await work();
      if (active() && !signal.aborted) status.textContent = describe(result);
    } catch (e) { failed('a signed check', e); if (active() && !signal.aborted) status.textContent = e.message; }
    finally { setBusy(false); if (active() && !signal.aborted) await refresh(); }
  };
  const send = async intent => {
    if (busy || !active() || signal.aborted) return;
    if (!canSend()) { status.textContent = 'Connect a verified sending route and agree before sending.'; return; }
    await run(() => sendProviderPresence(handle(), { ...intent, signal }), result => result?.outcome === 'delivered'
      ? 'SubEtha saved this message. A service receipt is not a signed answer. Connect your receiving route and check for replies.'
      : 'The send is unconfirmed. Use Check the previous send. Do not send it again.');
  };
  const checkMessage = async id => {
    if (busy || !active() || signal.aborted || !canSend()) return;
    await run(() => checkProviderPresenceMessage(handle(), id, { signal }), result => result.outcome === 'delivered'
      ? 'SubEtha storage receipt confirmed. This is not a signed identity answer or an approval.'
      : 'The signed send remains unconfirmed. Do not send it again. Check another way.');
  };
  async function refresh() {
    if (!active() || signal.aborted) return;
    const currentVersion = ++version;
    const [items, messages] = await Promise.all([listPresence(pair.id), listPresenceMessages(pair.id)]);
    if (!active() || signal.aborted || currentVersion !== version) return;
    const time = Math.floor(Date.now() / 1000);
    ask.disabled = busy || !canSend() || items.some(row => row.side === 'outgoing' && row.state === 'pending' &&
      row.expires > time && row.kind === kind.value && row.practice === practice.checked);
    const key = JSON.stringify([items, messages, items.map(row => row.expires > time), canSend(), busy, handle()?.id]);
    if (key === rendered) return;
    rendered = key;
    rows.replaceChildren(...items.map(row => {
      const current = row.expires > time;
      const meaning = row.state === 'not-me' ? (row.side === 'incoming' ? 'You chose That was not me. Check the send status and call them on the number you already have.' : 'They answered That was not me. Slow down and use another way.')
        : !current ? 'This check has ended. No current answer. Slow down and use another way.'
          : row.state === 'yes' ? (row.side === 'incoming' ? 'You chose Yes. The send may still be unconfirmed. This does not approve a protected action.' : 'Yes: the paired device signed this answer. Check the request carefully. This does not approve a protected action.')
            : row.side === 'incoming' ? 'Did you just ask this person for this?' : 'Waiting for their signed answer. Do not go ahead while waiting.';
      return h('section', { 'data-presence-state': current || row.state === 'not-me' ? row.state : 'no-answer' },
        h('h3', {}, `${row.practice ? 'PRACTICE. ' : ''}${row.side === 'incoming' ? 'They ask about' : 'You asked about'} ${kinds[row.kind]}`), note(meaning),
        row.side === 'incoming' && current && ['waiting', 'yes', 'not-me'].includes(row.state) && h('div', {},
          row.state === 'waiting' && button('Yes, I just asked for this', () => send({ requestId: row.id, decision: 'yes' }), '', 'presence-yes'),
          row.state !== 'not-me' && button('That was not me', () => send({ requestId: row.id, decision: 'not-me' }), '', 'presence-not-me')),
        ...messages.filter(message => message.questionId === row.id).map(message => h('div', {},
          note(`${message.decision === 'yes' ? 'Your Yes answer' : message.decision === 'not-me' ? 'Your not-me answer' : 'Your question'}: ${message.state === 'delivered'
            ? 'stored by SubEtha. This is only a service receipt.' : message.state === 'unconfirmed' ? 'send unconfirmed. Do not send again.'
              : message.state === 'cancelled' ? 'cancelled here before dispatch.' : 'not confirmed as sent.'}`),
          message.receiptId && h('p', { class: 'receipt' }, `Service receipt: ${message.receiptId}`),
          message.state === 'unconfirmed' && button('Check this message’s saved receipt', () => checkMessage(message.id), '', `presence-receipt-${message.id}`))));
    }));
    if (!items.length) rows.append(note('There are no signed checks on this device.'));
    rows.querySelectorAll('button').forEach(el => { el.disabled = busy || !canSend(); });
    for (const message of messages) if (message.channel !== handle()?.id) {
      const check = rows.querySelector(`[data-testid="presence-receipt-${message.id}"]`);
      if (check) check.disabled = true;
    }
  }
  const ask = button('Ask: did you just request this?', () => send({ kind: kind.value, practice: practice.checked }), '', 'presence-ask');
  const el = h('section', {}, h('h2', {}, compact ? 'Saved questions and answers' : 'Signed side-channel checks'),
    compact ? rows : note('Use this separate paired-device channel to check a request made by phone or message. Both directions must have verified online routes. A reply lasts at most two minutes. A missing reply means slow down.'),
    !compact && link('Set up and compare signing keys first', `#/p/${pair.id}/presence-setup`),
    compact && h('h3', {}, 'Ask a new signed question'),
    h('label', {}, 'What did they ask for?', kind), h('label', {}, practice, ' This is a practice.'),
    ask,
    button('Read signed checks saved on this device', refresh, '', 'presence-read'), status, !compact && rows,
    note(compact ? 'Both people need verified sending and receiving routes. Answers last at most two minutes. No answer means slow down and check another way.'
      : 'To reply, connect your saved sending route. To receive, connect your receiving route and tap Check for alerts now. Optional background delivery can also receive signed checks. A yes answer never skips DBA approvals or waits.'));
  for (const input of [kind, practice]) input.addEventListener('change', () => { void refresh(); });
  return { el, refresh, isBusy: () => busy };
}
