/** Parts that every screen with an online feature shows in the same words. */
import { stopBackgroundAlerts } from '../background-alerts.js';
import { DISCLOSURES } from '../disclosures.js';
import { sharing } from '../sharing.js';
import { button, h } from '../ui.js';

/** What is sent, who gets it, how long it stays and how to stop it, from a statement's `sends`. */
export const sendsList = (sends) => sends.map((send) => h('dl', {}, ...[
  ['What leaves this device', send.what], ['Who receives it', send.to],
  ['How long it stays', send.kept], ['How to stop it', send.stop],
].flatMap(([label, text]) => [h('dt', {}, label), h('dd', {}, text)])));

export const statementFor = (feature) => DISCLOSURES.find((statement) => statement.feature === feature);

/** One feature's disclosure, folded up. Pass `summary: false` where the screen shows the summary itself, in the open. */
export function whatLeaves(feature, { title = 'What leaves this device and how to stop', summary = true } = {}) {
  const statement = statementFor(feature);
  return h('details', {}, h('summary', {}, title), summary && h('p', {}, statement.summary), ...sendsList(statement.sends));
}

export const stopSharingButton = (testid) => button('Stop all app sharing', () => {
  sharing.stopAll();
  void stopBackgroundAlerts().catch(() => {});
}, '', testid);

/** Where DBA's own approval page appears. Added to the page only while connecting. */
export const approvalBox = () => h('section', { class: 'dba-approval', 'aria-label': 'DBA approval' });
