import { deleteEverything } from '../device-data.js';
import { openReport, reportsOn } from '../problem-reports.js';
import { back, button, go, h, link, mount } from '../ui.js';
import { initializeUnlock } from './unlock.js';

export const APP_VERSION = '0.1.0';

export async function aboutScreen() {
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted().catch(() => false) : false;
  let armed = false;
  const wipeButton = button('Delete everything on this device', async () => {
    if (!armed) {
      armed = true;
      wipeButton.textContent = 'Tap again to delete every pair and sheet. This cannot be undone.';
      wipeButton.classList.add('danger');
      return;
    }
    await deleteEverything();
    await initializeUnlock();
    go('#/setup');
  }, '', 'wipe');
  mount('About',
    back(),
    h('h1', {}, 'About this app'),
    h('h2', {}, 'What this app sends'),
    h('p', { class: 'disclosure', testid: 'disclosure' }, 'Pairing and code checks stay on this device. Online alerts need your separate consent.'),
    link('See each feature and app sharing history', '#/disclosures', '', 'disclosures'),
    h('p', {}, 'Your pairs, their secret keys, your check history and your paper sheets are kept in this browser on this device. The keys are stored so that they cannot be copied out of the browser.'),
    h('p', {}, 'Your limits checkup and any response notes are kept here too. An exported file or printout is outside this app’s protection. An encrypted copy needs its separate opening key; anyone with both files can read it. Nothing is uploaded. Official guidance links open another website only when you choose them.'),
    h('p', {}, 'Once loaded, the app works with no internet connection. Local checks need no account. Optional online alerts connect to SubEtha only after separate setup and consent.'),
    h('h2', {}, 'Keeping your pairs safe'),
    link('Device unlock', '#/unlock-settings', '', 'unlock-settings'),
    h('p', { testid: 'persisted' }, persisted
      ? 'This browser has agreed to keep the app\'s data.'
      : 'This browser may clear the app\'s data if the phone runs low on space or the app is not used for a while. Add the app to your home screen to keep it. If your pairs are lost, simply pair again in person.'),
    h('p', {}, 'If your phone is lost or stolen, tell the people you paired with. They should delete the pair and pair again with your new phone, in person.'),
    reportsOn() && [h('h2', {}, 'If something goes wrong'),
      h('p', {}, 'Report a problem to the people who run this copy. You need no account. You see exactly what will be sent first, and nothing is sent until you press Send. It leaves out names, keys, circles and who checked whom.'),
      button('Report a problem', openReport, '', 'about-report')],
    h('h2', {}, 'Open and checkable'),
    h('p', {}, `Version ${APP_VERSION}. The app, its protocol and its test vectors are open source (MIT).`),
    h('p', {}, h('a', { href: 'https://github.com/curtcox/P2PMFA', rel: 'noopener' }, 'Source code and protocol')),
    h('h2', {}, 'Start over'),
    wipeButton);
}
