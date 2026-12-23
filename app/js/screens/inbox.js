/** Local inbox UI. It never reconnects, checks a provider or acknowledges a message. */
import { failed } from '../problem-log.js';
import { listPairs } from '../pairs.js';
import { alertNow } from '../alert-storage.js';
import { listSavedAlerts, openSavedAlert, dismissSavedAlert } from '../saved-alerts.js';
import { back, button, formatDate, h, link, mount, note, onLeave } from '../ui.js';

const kinds = { money: 'money', secret: 'a secret or a code', pickup: 'a pickup or a ride', other: 'something else' };

export async function inboxScreen(pairId = null) {
  const requestedHash = location.hash;
  const initialPairs = await listPairs(), selected = initialPairs.find(pair => pair.id === pairId);
  if (location.hash !== requestedHash) return;
  if (pairId && !selected) return mount('Saved alerts', back(), h('h1', {}, 'That pair is no longer on this device'));
  const controller = new AbortController(), signal = controller.signal, opened = new Map();
  let active = false, busy = false, rows = [], pairs = initialPairs, version = 0, rendered = '';
  const status = h('p', { role: 'status', testid: 'inbox-status' }, 'Only alerts already saved on this device appear here. No account is connected.');
  const count = h('p', { testid: 'inbox-count' }), items = h('div', { testid: 'inbox-items' });
  const controls = () => items.querySelectorAll('button').forEach(el => { el.disabled = busy || signal.aborted; });
  const act = async work => {
    if (!active || busy || signal.aborted) return;
    busy = true; controls();
    try { await work(); }
    catch (error) {
      failed('an inbox action', error);
      if (active && !signal.aborted) status.textContent = error.name === 'OperationError' || error.name === 'SyntaxError'
        ? 'This alert could not be opened. Slow down and check another way.' : error.message || 'This alert is no longer available. Check another way.';
    } finally {
      busy = false;
      if (active && !signal.aborted) { await refresh().catch(() => { status.textContent = 'Saved alerts could not be reopened.'; }); controls(); }
    }
  };
  function render() {
    if (!active || signal.aborted) return;
    const time = alertNow();
    rows = rows.filter(row => row.expires > time);
    const ids = new Set(rows.map(row => row.id));
    for (const [id, event] of opened) if (!ids.has(id) || event.expires <= time) opened.delete(id);
    const key = JSON.stringify([rows, pairs.map(p => [p.id, p.name]), [...opened]]);
    if (key === rendered) return;
    rendered = key;
    const unread = rows.filter(row => !row.read).length;
    count.textContent = `${unread} unread. ${rows.length} current saved alert${rows.length === 1 ? '' : 's'}.`;
    items.replaceChildren(...rows.map(row => {
      const name = pairs.find(pair => pair.id === row.pairId)?.name || 'Your paired person', event = opened.get(row.id);
      const heading = event ? `${event.practice ? 'PRACTICE. ' : ''}${event.phase ? 'Signed check' : 'Callback request'} from ${name}`
        : `${row.read ? 'Saved alert' : 'New saved alert'} from ${name}`;
      const body = event && (event.phase
        ? event.decision === 'not-me' ? 'They answered That was not me. Slow down and use another way. Read the current signed check before doing anything.'
          : `Signed ${event.phase === 'question' ? 'question' : 'answer'} about ${kinds[event.kind]}. Read the signed question and answer list before doing anything. This is not approval for a protected action.`
        : event.practice ? 'This is a practice. No real help is being requested.'
          : `${name} asks you to call back. Use the number you already had. Slow down and check any request for money, a code or a secret.`);
      return h('section', { 'data-inbox-id': row.id }, h('h2', {}, heading), h('p', {}, `Saved ${formatDate(row.received * 1000)}.`),
        event && note(body),
        event?.phase && link('Read signed questions and answers', `#/p/${row.pairId}/signed-check`),
        event && !event.phase && !event.practice && link(`Open my checks with ${name}`, `#/p/${row.pairId}`),
        !event && button('Open this saved alert', () => act(async () => {
          const value = await openSavedAlert(row.handle, row.id, { signal });
          if (active && !signal.aborted && value.expires > alertNow()) {
            opened.set(row.id, value); status.textContent = 'Opened here. Nothing was sent to the other person.';
          }
        }), '', `inbox-open-${row.id}`),
        event && button('Close this alert', () => { opened.delete(row.id); render(); controls(); }, 'quiet', `inbox-close-${row.id}`),
        button('Dismiss from this device', () => act(async () => {
          await dismissSavedAlert(row.handle, row.id, { signal });
          opened.delete(row.id);
          if (active && !signal.aborted) status.textContent = 'Dismissed here. Nothing was sent. Old copies cannot be received again while replay protection is current.';
        }), 'quiet', `inbox-dismiss-${row.id}`));
    }));
    if (!rows.length) items.append(note('No current alerts are saved here. This does not prove that nobody sent one. Call another way if you need to check.'));
    controls();
  }
  async function refresh() {
    const current = ++version;
    const [next, people] = await Promise.all([listSavedAlerts(pairId, { signal }), listPairs()]);
    if (!active || signal.aborted || current !== version) return;
    pairs = people; rows = next.filter(row => people.some(pair => pair.id === row.pairId)); render();
  }
  const refreshButton = button('Refresh the saved list on this device', () => act(refresh), '', 'inbox-refresh');
  active = mount('Saved alerts', back(pairId ? `#/p/${pairId}` : '#/'), h('h1', {}, selected ? `Saved alerts from ${selected.name}` : 'Saved alerts'),
    note('Open an alert to read it. Read marks and dismissal stay on this device. They do not tell anyone you saw an alert or reached a person.'),
    status, count, items, refreshButton,
    pairId ? link('Connect my account to check for new alerts', `#/p/${pairId}/receive`, '', 'inbox-connect')
      : note('To check a provider for new alerts, open that person’s saved inbox and choose Connect my account. This saved list makes no provider requests.'),
    ...(!pairId ? pairs.map(pair => link(`Check for new alerts from ${pair.name}`, `#/p/${pair.id}/receive`)) : []),
    link('Slow down', '#/slow-down'));
  if (!active) return;
  const expiryTimer = setInterval(render, 250);
  const localTimer = setInterval(() => { if (!busy) void refresh().catch(() => {
    if (active && !signal.aborted) { opened.clear(); rows = []; render(); status.textContent = 'Saved alerts could not be checked on this device. Reopen this page.'; }
  }); }, 3000);
  const hide = () => {
    if (!document.hidden) return;
    controller.abort(); opened.clear(); rows = []; items.replaceChildren(); count.textContent = '';
    clearInterval(expiryTimer); clearInterval(localTimer);
    refreshButton.disabled = true; status.textContent = 'Saved alerts are hidden. Reopen this page to read them.';
  };
  // The next screen may await storage before mounting. Fence decryption at the hash
  // change itself, rather than waiting for mount() to run the previous cleanup.
  const leave = () => { controller.abort(); opened.clear(); rows = []; items.replaceChildren(); clearInterval(expiryTimer); clearInterval(localTimer); };
  document.addEventListener('visibilitychange', hide);
  window.addEventListener('hashchange', leave);
  onLeave(() => { active = false; leave(); document.removeEventListener('visibilitychange', hide); window.removeEventListener('hashchange', leave); });
  await refresh().catch(() => { if (active && !signal.aborted) status.textContent = 'Saved alerts could not be opened. Reopen this page.'; });
}
