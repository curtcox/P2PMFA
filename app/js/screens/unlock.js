import { authenticateUnlock, enrollUnlock, savedUnlock, saveUnlock, securityKeyAvailable, turnOffUnlock, unlockAvailable } from '../device-unlock.js';
import { lockReports } from '../problem-reports.js';
import { back, button, go, h, link, mount, mountLocked, note, resumeScreens } from '../ui.js';

let unlocked = false;
let enabled = false;
let kind = 'platform';
let attempt = null;
let revision = 0;

export async function initializeUnlock() {
  const saved = await savedUnlock();
  enabled = !!saved;
  kind = saved?.attachment === 'cross-platform' ? 'cross-platform' : 'platform';
  unlocked = false;
  if (!enabled) resumeScreens();
  lockReports(enabled);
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
  lockReports(true);
  const error = h('p', { role: 'alert', testid: 'unlock-error' });
  const unlock = button('Unlock this app', async () => {
    if (attempt) return;
    const current = revision;
    const controller = new AbortController();
    attempt = controller;
    unlock.disabled = true;
    try {
      const saved = await savedUnlock();
      if (!saved) throw new Error('Missing unlock key');
      await authenticateUnlock(saved, controller.signal);
      if (current !== revision || controller.signal.aborted) return;
      unlocked = true;
      resumeScreens();
      lockReports(false);
      go(location.hash || '#/');
    } catch {
      error.textContent = 'The app is still locked. Try again with your device unlock.';
    } finally {
      if (attempt === controller) attempt = null;
      unlock.disabled = false;
    }
  }, 'primary', 'unlock');
  mountLocked('Locked', h('h1', { testid: 'locked' }, 'Unlock to use your pairs'),
    h('p', {}, kind === 'cross-platform'
      ? 'Insert or tap your FIDO2 security key and enter its PIN.'
      : 'Use your fingerprint, face or device PIN.'), unlock, error,
    note('If device unlock is lost, clear this site’s data in your browser settings. You will need to pair again in person.'));
}

export async function unlockSettingsScreen() {
  const supported = await unlockAvailable();
  const hasKeyApi = securityKeyAvailable();
  const error = h('p', { role: 'alert', testid: 'unlock-settings-error' });
  const runToggle = async (attachment, btn) => {
    if (attempt) return;
    const current = revision;
    const controller = new AbortController();
    attempt = controller;
    btn.disabled = true;
    try {
      const saved = enabled ? await savedUnlock() : await enrollUnlock(controller.signal, attachment);
      if (enabled) await authenticateUnlock(saved, controller.signal);
      if (current !== revision || controller.signal.aborted) return;
      await (enabled ? turnOffUnlock() : saveUnlock(saved));
      enabled = !enabled;
      kind = enabled ? (saved.attachment === 'cross-platform' ? 'cross-platform' : 'platform') : 'platform';
      if (!enabled) resumeScreens();
      // Close the gap if the app was hidden while the setting was being stored.
      if (current !== revision || document.hidden) { lockDevice(); return; }
      unlocked = enabled;
      go('#/unlock-settings');
    } catch {
      error.textContent = 'The setting did not change. Try again with your device unlock or security key.';
    } finally {
      if (attempt === controller) attempt = null;
      btn.disabled = false;
    }
  };
  const change = button(enabled ? 'Turn off device unlock' : 'Turn on device unlock', () => runToggle('platform', change), 'primary', 'unlock-toggle');
  const keyBtn = button('Turn on unlock with a FIDO2 security key (USB or NFC)', () => runToggle('cross-platform', keyBtn), '', 'unlock-security-key');
  const statusText = !enabled
    ? 'Device unlock is off.'
    : (kind === 'cross-platform' ? 'Device unlock is on (FIDO2 security key).' : 'Device unlock is on.');
  mount('Device unlock', back('#/about'), h('h1', {}, 'Device unlock'),
    h('p', { testid: 'unlock-status' }, statusText),
    h('p', {}, 'Ask for your fingerprint, face, device PIN, or a FIDO2 hardware security key before using this app. It locks when you leave the app, reload it, or tap Lock now.'),
    note('This is a lock on the app screen. It does not encrypt your stored pairs. Keep your phone and browser safe too.'),
    note('The app receives no fingerprint or face data. Your device, security key or passkey provider handles the unlock under its own settings.'),
    enabled || supported ? change : note('This browser does not offer built-in screen unlock. You can still use a security key below if supported, or set a screen lock on your phone.'),
    !enabled && hasKeyApi ? keyBtn : null,
    enabled && button('Lock now', lockDevice, '', 'lock-now'), error,
    link('NFC tags and helpful devices', '#/tokens', 'quiet', 'unlock-tokens'),
    link('Back to About', '#/about'));
}
