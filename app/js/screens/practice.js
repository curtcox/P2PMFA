import { sharing } from '../sharing.js';
import { DISCLOSURES } from '../disclosures.js';
import { openDbaFrame } from '../providers/dba-frame.js';
import { stopBackgroundAlerts } from '../background-alerts.js';
import { disconnectAllAlertProviders } from '../online-alerts.js';
import { createHashbinPractice, practiceApproval, practiceGrants, verifiesPracticeApproval } from '../providers/hashbin-practice.js';
import { listPractices, preparePractice, claimPractice, finishPractice } from '../practice-storage.js';
import { back, button, h, mount, note, onLeave } from '../ui.js';

export async function practiceScreen() {
  const revision = sharing.state().revision, controller = new AbortController(), approvalController = new AbortController();
  const signal = controller.signal;
  let active = false, busy = false, frame = null, connectedGate = null, connectedCid = null, intent = null, connecting = false;
  const gate = h('input', { type: 'text', autocomplete: 'off', spellcheck: false, testid: 'practice-gate' });
  const consent = h('input', { type: 'checkbox', testid: 'practice-consent' });
  const circle = h('input', { type: 'checkbox', testid: 'practice-circle' });
  const example = h('textarea', { readonly: true, rows: 12, testid: 'practice-grants' });
  const bytes = h('pre', { class: 'evidence-notes', testid: 'practice-bytes' }), ledger = h('div', { testid: 'practice-ledger' });
  const status = h('p', { role: 'status', testid: 'practice-status' });
  const frameBox = h('section', { class: 'dba-approval', 'aria-label': 'DBA approval' });
  const actions = [];
  const agree = () => {
    if (!consent.checked) throw new Error('Read and agree to the practice sharing details first.');
    sharing.allow('practice-publish', 'own-account', revision);
  };
  const adapter = () => createHashbinPractice({ request: (url, options) => frame.request(url, options) });
  async function refresh() {
    const saved = await listPractices();
    if (!active) return;
    ledger.replaceChildren(...saved.map(row => h('section', {}, h('h3', {}, 'PRACTICE'),
      h('p', { class: 'receipt' }, `Practice ID: ${row.id}`), h('p', {}, row.state === 'stored' ? 'Exact public practice bytes confirmed. This does not protect other account actions.' : row.state === 'prepared' ? 'Prepared on this device. Not sent.' : 'Outcome unconfirmed. Do not publish these bytes again.'),
      row.state === 'unconfirmed' && action('Check these saved bytes without publishing again', async () => {
        agree(); const result = await adapter().reconcile(row, { signal });
        await finishPractice(row.id, result, revision);
        if (active) status.textContent = result.outcome === 'stored' ? 'The exact practice bytes are stored. The original publishing charge is not confirmed by this readback.' : 'No stored bytes were confirmed. This does not prove the upload failed. Do not publish again.';
      }, 'practice-reconcile'))));
  }
  function action(label, fn, testid) {
    return button(label, async () => {
      if (!active || busy || signal.aborted) return;
      busy = true; actions.forEach(el => { el.disabled = true; });
      try { await fn(); }
      catch (e) { if (active) status.textContent = sharing.state().revision !== revision ? 'Sharing is stopped. Reopen this page to check any unconfirmed practice.' : `${e.message || 'This action stopped.'} Any attempted upload may already have reached HashBin.`; }
      finally { busy = false; if (active) { actions.forEach(el => { el.disabled = false; }); await refresh(); } }
    }, '', testid);
  }
  const prepare = action('Prepare invented practice bytes', async () => {
    intent = await preparePractice(gate.value.trim(), revision);
    if (active) { bytes.textContent = intent.body; example.value = JSON.stringify(practiceApproval(intent.gate, intent.cid), null, 2); status.textContent = 'Prepared locally. Review these exact public bytes.'; }
  }, 'practice-prepare');
  const connect = action('Sign in with DBA for this practice', async () => {
    agree();
    const chosen = gate.value.trim();
    if (!circle.checked || !intent || intent.gate !== chosen) throw new Error('Check the active circle in DBA, then prepare this practice first.');
    const prepared = { ...intent };
    // The pinned frame stores one credential per app origin. A new audience can replace it.
    await stopBackgroundAlerts(); disconnectAllAlertProviders();
    frame?.disconnect(); frame = null; connectedGate = null; connectedCid = null; connecting = true;
    document.body.append(frameBox);
    try {
      const client = await sharing.run('practice-publish', ({ signal: consentSignal }) => openDbaFrame(frameBox, practiceGrants(prepared.cid), {
        signal: AbortSignal.any([approvalController.signal, consentSignal]), audience: 'hashbin.org', requestTimeout: 310000,
        validateConnection: value => verifiesPracticeApproval(value, chosen, prepared.cid),
      }));
      if (!active || signal.aborted || intent?.id !== prepared.id || gate.value.trim() !== chosen) { client.disconnect(); return; }
      frame = client; connectedGate = chosen; connectedCid = prepared.cid;
      status.textContent = 'DBA permission checked: only these exact practice bytes, one use, one-cent monthly cap, chosen gate and at least fifteen seconds. Review and publish the practice.';
    } finally { connecting = false; if (!active) { approvalController.abort(); frameBox.remove(); } }
  }, 'practice-connect');
  const publish = action('Publish these PRACTICE bytes with DBA approvals and wait', async () => {
    agree();
    if (!frame || connectedGate !== gate.value.trim() || !intent || connectedCid !== intent.cid) throw new Error('Sign in for this prepared practice first.');
    const claimed = await claimPractice(intent.id, connectedGate, revision);
    status.textContent = 'Waiting for DBA. Helpers answer in their own DBA dashboard. A signed identity reply does not approve this publish. Leaving may leave the outcome unconfirmed.';
    const result = await adapter().publish(claimed, { signal });
    await finishPractice(claimed.id, result, revision);
    if (active) status.textContent = `Exact practice bytes confirmed. HashBin receipt: ${result.costCents} cent. DBA enforced this credential’s gates and wait.`;
  }, 'practice-publish');
  actions.push(prepare, connect, publish);
  const statement = DISCLOSURES.find(item => item.feature === 'practice-publish');
  active = mount('Practice approvals and waits', back(), h('h1', {}, 'PRACTICE: publish with approvals and a wait'),
    note('This publishes a small, invented public text through your own HashBin account. It is a real upload with a maximum publishing charge of one cent for one month. No money transfer or private notes are sent.'),
    note('DBA has its own enrollment and approval fees, shown on its approval page. The one-cent cap is for HashBin publishing.'),
    note('First link your DBA account in HashBin. In DBA, create an active circle with at least two other approvers and a minimum fifteen-second wait. Each helper must accept. Use the gate ID of that circle.'),
    h('a', { class: 'btn', href: 'https://devicebasedauth.org/app.html', target: '_blank', rel: 'noopener noreferrer' }, 'Open DBA: set up the circle, answer approvals or revoke this app’s device'),
    h('a', { class: 'btn', href: 'https://hashbin.org', target: '_blank', rel: 'noopener noreferrer' }, 'Open my HashBin account'),
    note('This practice checks one limited credential. Other account sign-ins, API keys and recovery can still bypass it. It does not protect money, response notes or every HashBin action.'),
    note('DBA sign-in for this practice can replace this app’s earlier device permission. It turns off local background alerts. Afterwards, reconnect those routes and remove old endpoints in SubEtha to stop their rent.'),
    h('label', {}, 'Your DBA circle gate ID', gate), h('label', {}, circle, ' I checked that this is an active circle with at least two other approvers.'), prepare, bytes,
    h('h2', {}, 'Add the gate on DBA’s approval page'),
    note('DBA lets you edit the grants before approving this device. Replace the grants there with the text below. An ungated permission, owner alternative or reusable approval is refused by this app. The app checks the returned constraints; your circle’s roster is checked in DBA.'),
    h('label', {}, 'Copy these narrowed grants into DBA’s Edit the grants field', example),
    h('p', {}, 'With your agreement, invented practice bytes become public on HashBin after your chosen DBA gate and wait. Private notes and pair keys stay on this device.'), ...statement.sends.map(item => h('dl', {}, ...Object.entries(item).flatMap(([label, value]) => [h('dt', {}, label), h('dd', {}, value)]))),
    h('label', {}, consent, ' I agree to these DBA and HashBin practice requests.'), connect, publish, status,
    button('Stop all app sharing', () => { sharing.stopAll(); }, '', 'practice-stop'),
    h('h2', {}, 'Saved practices'), ledger,
    note('Only one publish is allowed by this device permission. Revoke the app device in DBA before setting up a later practice. App stops disconnect this page; they cannot recall public bytes or remove a service wait. A lost reply is checked by reading the saved hash, never by uploading again.'));
  if (!active) return;
  void refresh().catch(() => {});
  gate.addEventListener('input', () => { frame?.disconnect(); frame = null; connectedGate = null; connectedCid = null; intent = null; example.value = ''; bytes.textContent = ''; circle.checked = false; });
  const unsubscribe = sharing.subscribe(state => {
    if (state.stopped || state.revision !== revision) { frame?.disconnect(); frame = null; approvalController.abort(); if (active) status.textContent = 'Sharing is stopped. Reopen this page to agree again and check any unconfirmed practice.'; }
  });
  onLeave(() => {
    active = false; controller.abort(); frame?.disconnect(); unsubscribe();
    if (!connecting || !document.hidden) { approvalController.abort(); frameBox.remove(); }
  });
}
