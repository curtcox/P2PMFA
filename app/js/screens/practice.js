import { SERVICES, audience } from '../services.js';
import { sharing } from '../sharing.js';
import { DISCLOSURES, FEATURES } from '../disclosures.js';
import { openDbaFrame } from '../providers/dba-frame.js';
import { stopBackgroundAlerts } from '../background-alerts.js';
import { disconnectAllAlertProviders } from '../online-alerts.js';
import { createHashbinOperation, operationGrants, verifiesOperationApproval } from '../providers/hashbin-operation.js';
import { createCirclePolicy, circlePracticeApproval, circlePracticeGrants, verifiesCirclePracticeApproval } from '../providers/circle-policy.js';
import { listPractices, preparePractice, bindPracticeAccount, claimPractice, finishPractice } from '../practice-storage.js';
import { back, button, h, link, mount, note, onLeave } from '../ui.js';

function secondsInWords(n) {
  const small = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  if (n < 20) return small[n];
  if (n < 100) return ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'][Math.floor(n / 10)] + (n % 10 ? ` ${small[n % 10]}` : '');
  return `${small[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${secondsInWords(n % 100)}` : ''}`;
}

export async function practiceScreen() {
  const revision = sharing.state().revision, controller = new AbortController(), approvalController = new AbortController();
  const signal = controller.signal;
  let active = false, busy = false, frame = null, connectedGate = null, connectedId = null, intent = null, connecting = false, approving = false, connectionController = new AbortController();
  const gate = h('input', { type: 'text', autocomplete: 'off', spellcheck: false, testid: 'practice-gate' });
  const consent = h('input', { type: 'checkbox', testid: 'practice-consent' });
  const circle = h('p', { role: 'status', testid: 'practice-policy' }, 'Your circle has not been checked by this app.');
  const example = h('textarea', { readonly: true, rows: 12, testid: 'practice-grants' });
  const bytes = h('pre', { class: 'evidence-notes', testid: 'practice-bytes' }), ledger = h('div', { testid: 'practice-ledger' });
  const status = h('p', { role: 'status', testid: 'practice-status' });
  const frameBox = h('section', { class: 'dba-approval', 'aria-label': 'DBA approval' });
  const actions = [];
  const agree = () => {
    if (!consent.checked) throw new Error('Read and agree to the practice sharing details first.');
    sharing.allow(FEATURES.practicePublish, 'own-account', revision);
  };
  const adapter = (client = frame) => createHashbinOperation({ request: (url, options) => {
    if (!client) throw new Error('Connect this saved practice’s original account first.');
    return client.request(url, options);
  } });
  const policyAdapter = client => createCirclePolicy({ request: (url, options) => client.request(url, options) });
  const invalidate = () => {
    connectionController.abort(); frame?.disconnect(); frame = null; connectedGate = null; connectedId = null;
    circle.textContent = 'Connect again for a current circle check.';
  };
  async function refresh() {
    const saved = await listPractices();
    if (!active) return;
    ledger.replaceChildren(...saved.map(row => h('section', {}, h('h3', {}, 'PRACTICE'),
      h('p', { class: 'receipt' }, `Practice ID: ${row.id}`), h('p', {}, row.state === 'stored' ? 'Exact public practice bytes confirmed. This does not protect other account actions.' : row.state === 'prepared' ? 'Prepared on this device. Not sent.' : 'Outcome unconfirmed. Do not publish these bytes again.'),
      row.operationReceipt && note(`Original publishing charge confirmed: ${row.costCents} cent. This saved receipt can be read offline.`),
      row.state === 'unconfirmed' && row.operationVersion === 1 && action('Connect to check this saved practice', async () => {
        agree(); await connectPractice(row, true);
      }, 'practice-recovery-connect'),
      row.state === 'unconfirmed' && action('Check these saved bytes without publishing again', async () => {
        if (row.operationVersion === 1 && connectedId !== row.id) throw new Error('Connect this saved practice’s original account first.');
        agree(); const result = await adapter().reconcile(row, { signal });
        await finishPractice(row.id, result, revision);
        if (active) status.textContent = result.outcome === 'stored' ? result.operationReceipt
          ? 'The exact practice bytes and original publishing charge are confirmed. Nothing was published again.'
          : 'The exact practice bytes are stored. The original publishing charge is not confirmed by this readback.' : 'The publish is unconfirmed. Do not publish again.';
      }, 'practice-reconcile'))));
  }
  function action(label, fn, testid) {
    return button(label, async () => {
      if (!active || busy || signal.aborted) return;
      busy = true; actions.forEach(el => { el.disabled = true; });
      try { await fn(); }
      catch (e) { if (active) status.textContent = sharing.state().revision !== revision ? 'Sharing is stopped. Reopen this page to check any unconfirmed practice.' : `${e.message || 'This action stopped.'} Any attempted upload may already have reached HashBin.`; }
      finally { busy = false; if (active) { actions.forEach(el => { el.disabled = false; }); await refresh().catch(() => { status.textContent = 'The saved practices could not be verified.'; }); } }
    }, '', testid);
  }
  const prepare = action('Prepare invented practice bytes', async () => {
    intent = await preparePractice(gate.value.trim(), revision);
    invalidate();
    if (active) { bytes.textContent = intent.body; example.value = JSON.stringify(circlePracticeApproval(intent), null, 2); status.textContent = 'Prepared locally. Review these exact public bytes.'; }
  }, 'practice-prepare');
  async function connectPractice(row, recovery = false) {
    const prepared = { ...row }, chosen = prepared.gate;
    invalidate(); connectionController = new AbortController();
    const attempt = connectionController, networkSignal = AbortSignal.any([signal, attempt.signal]);
    const current = () => active && !document.hidden && !networkSignal.aborted && consent.checked && (recovery || intent?.id === prepared.id && gate.value.trim() === chosen);
    // The pinned frame stores one credential per app origin. A new audience can replace it.
    await stopBackgroundAlerts(); disconnectAllAlertProviders();
    if (!current()) return;
    frame?.disconnect(); frame = null; connectedGate = null; connectedId = null; connecting = true;
    document.body.append(frameBox);
    try {
      approving = true;
      const client = await sharing.run(FEATURES.practicePublish, ({ signal: consentSignal }) => openDbaFrame(frameBox, recovery ? operationGrants(prepared) : circlePracticeGrants(prepared), {
        signal: AbortSignal.any([approvalController.signal, consentSignal, attempt.signal]), audience: audience('hashbin'), circlePolicyGate: chosen, requestTimeout: 310000,
        validateConnection: value => verifiesCirclePracticeApproval(value, prepared) || recovery && verifiesOperationApproval(value, prepared),
      }));
      approving = false;
      try {
        if (!current()) { client.disconnect(); return; }
        const policy = recovery ? null : await policyAdapter(client).check(chosen, null, { signal: networkSignal });
        if (!current()) { client.disconnect(); return; }
        const identified = await adapter(client).inspect(prepared, { signal: networkSignal });
        const bound = await bindPracticeAccount(prepared.id, identified.accountId, revision, networkSignal, policy);
        if (!current()) { client.disconnect(); return; }
        frame = client; connectedGate = chosen; connectedId = prepared.id;
        if (!recovery) intent = bound;
        circle.textContent = recovery ? 'Read-only receipt recovery. No circle check or publishing is needed.' : `Circle checked by DBA: ${['', '', 'two', 'three', 'four', 'five'][policy.n]} required approvers. Minimum wait: ${secondsInWords(policy.minWaitS)} seconds. Checked again before publishing.`;
        status.textContent = recovery ? 'Original account connected. Separately check the saved receipt. Connecting publishes nothing.'
          : 'DBA permission checked: this practice only, one use, one-cent cap, chosen gate and wait. Original account saved. Review and publish the practice.';
      } catch (error) { client.disconnect(); throw error; }
    } finally { approving = false; connecting = false; if (!active) { approvalController.abort(); frameBox.remove(); } }
  }
  const connect = action('Sign in with DBA for this practice', async () => {
    agree();
    if (!intent || intent.gate !== gate.value.trim()) throw new Error('Prepare this practice first. The app will check your circle when you connect.');
    await connectPractice(intent);
  }, 'practice-connect');
  const publish = action('Publish these PRACTICE bytes with DBA approvals and wait', async () => {
    agree();
    if (!frame || connectedGate !== gate.value.trim() || !intent || connectedId !== intent.id) throw new Error('Sign in for this prepared practice first.');
    if (intent.state !== 'prepared') throw new Error('This practice cannot be sent again. Check its saved receipt.');
    const prepared = { ...intent }, client = frame, networkSignal = AbortSignal.any([signal, connectionController.signal]);
    status.textContent = 'Waiting for DBA. Helpers answer in their own DBA dashboard. A signed identity reply does not approve this publish. Leaving may leave the outcome unconfirmed.';
    const result = await adapter(client).publish(prepared, { signal: networkSignal, beforeDispatch: async combined => {
      const policy = await policyAdapter(client).check(prepared.gate, prepared.circlePolicy, { signal: combined });
      if (!active || frame !== client || intent?.id !== prepared.id || gate.value.trim() !== prepared.gate || !consent.checked) throw new Error('Connect again for this practice.');
      await claimPractice(prepared.id, prepared.gate, revision, policy, combined);
      if (active && intent?.id === prepared.id) intent = { ...intent, state: 'unconfirmed' };
    } });
    await finishPractice(prepared.id, result, revision);
    if (active) status.textContent = `Exact practice bytes confirmed. HashBin receipt: ${result.costCents} cent. DBA enforced this credential’s gates and wait.`;
  }, FEATURES.practicePublish);
  actions.push(prepare, connect, publish);
  const statement = DISCLOSURES.find(item => item.feature === FEATURES.practicePublish);
  active = mount('Practice approvals and waits', back(), link('Set up or review an account circle', '#/account-circle'), h('h1', {}, 'PRACTICE: publish with approvals and a wait'),
    note('This publishes a small, invented public text through your own HashBin account. It is a real upload with a maximum publishing charge of one cent for one month. No money transfer or private notes are sent.'),
    note('DBA has its own enrollment and approval fees, shown on its approval page. The one-cent cap is for HashBin publishing.'),
    note('First link your DBA account in HashBin. In DBA, create an active circle with at least two other approvers and a minimum fifteen-second wait. Each helper must accept. Use the gate ID of that circle.'),
    h('a', { class: 'btn', href: `${SERVICES.dba}/app.html`, target: '_blank', rel: 'noopener noreferrer' }, 'Open DBA: set up the circle, answer approvals or revoke this app’s device'),
    h('a', { class: 'btn', href: SERVICES.hashbin, target: '_blank', rel: 'noopener noreferrer' }, 'Open my HashBin account'),
    note('This practice checks one limited credential. Other account sign-ins, API keys and recovery can still bypass it. It does not protect money, response notes or every HashBin action.'),
    note('DBA sign-in for this practice can replace this app’s earlier device permission. It turns off local background alerts. Afterwards, reconnect those routes and remove old endpoints in SubEtha to stop their rent.'),
    h('label', {}, 'Your DBA circle gate ID', gate), circle, prepare, bytes,
    h('h2', {}, 'Add the gate on DBA’s approval page'),
    note('DBA lets you edit the grants before approving this device. Replace the grants there with the text below. The app checks the returned constraints and your circle’s current quorum and wait. It does not read the private roster. A missing or changed circle check stops publishing. Policy reads have their own one-cent monthly device limit; enrollment and approval fees are separate.'),
    h('label', {}, 'Copy these narrowed grants into DBA’s Edit the grants field', example),
    h('p', {}, 'With your agreement, invented practice bytes become public on HashBin after your chosen DBA gate and wait. Private notes and pair keys stay on this device.'), ...statement.sends.map(item => h('dl', {}, ...Object.entries(item).flatMap(([label, value]) => [h('dt', {}, label), h('dd', {}, value)]))),
    h('label', {}, consent, ' I agree to these DBA and HashBin practice requests.'), connect, publish, status,
    button('Stop all app sharing', () => { sharing.stopAll(); }, '', 'practice-stop'),
    h('h2', {}, 'Saved practices'), ledger,
    note('Only one publish is allowed by this device permission. Revoke the app device in DBA before setting up a later practice. App stops disconnect this page; they cannot recall public bytes or remove a service wait. A lost reply is checked through the original account, never by uploading again.'));
  if (!active) return;
  void refresh().catch(() => { if (active) status.textContent = 'The saved practices could not be verified.'; });
  gate.addEventListener('input', () => { invalidate(); intent = null; example.value = ''; bytes.textContent = ''; });
  consent.addEventListener('change', () => { if (!consent.checked) invalidate(); });
  const hidden = () => { if (document.hidden && !approving) invalidate(); };
  document.addEventListener('visibilitychange', hidden);
  const unsubscribe = sharing.subscribe(state => {
    if (state.stopped || state.revision !== revision) { invalidate(); approvalController.abort(); if (active) status.textContent = 'Sharing is stopped. Reopen this page to agree again and check any unconfirmed practice.'; }
  });
  onLeave(() => {
    active = false; controller.abort(); frame?.disconnect(); unsubscribe(); document.removeEventListener('visibilitychange', hidden);
    if (!connecting || !document.hidden) { approvalController.abort(); frameBox.remove(); }
  });
}
