import { listPresence } from '../presence-mailbox.js';
import { sendProviderPresence } from '../online-alerts.js';
import { button, h, link, note } from '../ui.js';

const kinds = { money: 'money', secret: 'a secret or a code', pickup: 'a pickup or a ride', other: 'something else' };
export const presenceMessage = (event, name) => event.phase
  ? `${event.practice ? 'PRACTICE. ' : ''}Signed ${event.phase === 'question' ? 'question' : 'answer'} from ${name} about ${kinds[event.kind]}. Read the signed-check list below.`
  : event.practice ? `PRACTICE from ${name}. No real help is being requested.`
    : `${name} asks you to call back on the number you already have. Slow down and use another way to check.`;

/** Transport reconnects and polls remain explicit in the surrounding online-alert screen. */
export function presenceControls(pair, { handle, signal, active }) {
  const rows = h('div', { testid: 'presence-list' }), status = h('p', { role: 'status' });
  const kind = h('select', { testid: 'presence-kind' }, ...Object.entries(kinds).map(([value, text]) => h('option', { value }, text)));
  const practice = h('input', { type: 'checkbox', checked: true, testid: 'presence-practice' });
  let busy = false;
  const send = async intent => {
    if (busy || !active()) return;
    busy = true;
    try {
      const result = await sendProviderPresence(handle(), { ...intent, signal });
      if (active()) status.textContent = result?.outcome === 'delivered'
        ? 'SubEtha saved this message. A service receipt is not a signed answer. Connect your receiving route and check for replies.'
        : 'The send is unconfirmed. Use Check the previous send. Do not send it again.';
    } catch (e) { if (active()) status.textContent = e.message; }
    finally { busy = false; await refresh(); }
  };
  async function refresh() {
    const items = await listPresence(pair.id);
    if (!active()) return;
    const time = Math.floor(Date.now() / 1000);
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
          row.state !== 'not-me' && button('That was not me', () => send({ requestId: row.id, decision: 'not-me' }), '', 'presence-not-me')));
    }));
    if (!items.length) rows.append(note('There are no signed checks on this device.'));
  }
  const el = h('section', {}, h('h2', {}, 'Signed side-channel checks'),
    note('Use this separate paired-device channel to check a request made by phone or message. Both directions must have verified online routes. A reply lasts at most two minutes. A missing reply means slow down.'),
    link('Set up and compare signing keys first', `#/p/${pair.id}/presence-setup`),
    h('label', {}, 'What did they ask for?', kind), h('label', {}, practice, ' This is a practice.'),
    button('Ask: did you just request this?', () => send({ kind: kind.value, practice: practice.checked }), '', 'presence-ask'),
    button('Read signed checks saved on this device', refresh, '', 'presence-read'), status, rows,
    note('To reply, connect your saved sending route. To receive, connect your receiving route and tap Check for alerts now. Optional background delivery can also receive signed checks. A yes answer never skips DBA approvals or waits.'));
  return { el, refresh };
}
