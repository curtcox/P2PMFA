import { authenticateUnlock, enrollUnlock, unlockAvailable } from '../device-unlock.js';
import { getSetting, setSetting } from '../store.js';
import { back, button, go, h, link, mount, mountLocked, note, resumeScreens } from '../ui.js';

let unlocked = false;
let enabled = false;
let attempt = null;
let revision = 0;

export async function initializeUnlock() {
  enabled = !!(await getSetting('deviceUnlock'));
  unlocked = false;
  if (!enabled) resumeScreens();
}

export function lockDevice() {
  revision++;
  attempt?.abort();
  attempt = null;
  unlocked = false;
  if (enabled) lockedScreen();
}

export function requireUnlock() {
  if (!enabled || unlocked) return false;
  lockedScreen();
  return true;
}

function lockedScreen() {
  const error = h('p', { role: 'alert', testid: 'unlock-error' });
  const unlock = button('Unlock this app', async () => {
    if (attempt) return;
    const current = revision;
    const controller = new AbortController();
    attempt = controller;
    unlock.disabled = true;
    try {
      const saved = await getSetting('deviceUnlock');
      if (!saved) throw new Error('Missing unlock key');
      await authenticateUnlock(saved, controller.signal);
      if (current !== revision || controller.signal.aborted) return;
      unlocked = true;
      resumeScreens();
      go(location.hash || '#/');
    } catch {
      error.textContent = 'The app is still locked. Try again with your device unlock.';
    } finally {
      if (attempt === controller) attempt = null;
      unlock.disabled = false;
    }
  }, 'primary', 'unlock');
  mountLocked('Locked', h('h1', { testid: 'locked' }, 'Unlock to use your pairs'),
    h('p', {}, 'Use your fingerprint, face or device PIN.'), unlock, error,
    note('If device unlock is lost, clear this site’s data in your browser settings. You will need to pair again in person.'));
}

export async function unlockSettingsScreen() {
  const supported = await unlockAvailable();
  const error = h('p', { role: 'alert', testid: 'unlock-settings-error' });
  const change = button(enabled ? 'Turn off device unlock' : 'Turn on device unlock', async () => {
    if (attempt) return;
    const current = revision;
    const controller = new AbortController();
    attempt = controller;
    change.disabled = true;
    try {
      const saved = enabled ? await getSetting('deviceUnlock') : await enrollUnlock(controller.signal);
      if (enabled) await authenticateUnlock(saved, controller.signal);
      if (current !== revision || controller.signal.aborted) return;
      await setSetting('deviceUnlock', enabled ? null : saved);
      enabled = !enabled;
      if (!enabled) resumeScreens();
      // Close the gap if the app was hidden while the setting was being stored.
      if (current !== revision || document.hidden) { lockDevice(); return; }
      unlocked = enabled;
      go('#/unlock-settings');
    } catch {
      error.textContent = 'The setting did not change. Try again with your device unlock.';
    } finally {
      if (attempt === controller) attempt = null;
      change.disabled = false;
    }
  }, 'primary', 'unlock-toggle');
  mount('Device unlock', back('#/about'), h('h1', {}, 'Device unlock'),
    h('p', { testid: 'unlock-status' }, enabled ? 'Device unlock is on.' : 'Device unlock is off.'),
    h('p', {}, 'Ask for your fingerprint, face or device PIN before using this app. It locks when you leave the app, reload it, or tap Lock now.'),
    note('This is a lock on the app screen. It does not encrypt your stored pairs. Keep your phone and browser safe too.'),
    note('The app receives no fingerprint or face data. Your device or passkey provider may manage or sync the unlock credential according to its settings.'),
    enabled || supported ? change : note('This browser does not offer device unlock. You can still use the app. Set a screen lock on your phone.'),
    enabled && button('Lock now', lockDevice, '', 'lock-now'), error,
    link('Back to About', '#/about'));
}
