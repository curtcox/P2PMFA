/** Actions and endings for a screen that holds an online connection while it is open. */
import { failed as recordFailure } from '../problem-log.js';
import { sharing } from '../sharing.js';
import { button, onLeave } from '../ui.js';

/** Turns these fields, and every action button on the page, off or on. */
export function lockPage(fields, locked) {
  for (const el of [...fields, ...document.querySelectorAll('[data-page-action]')]) el.disabled = locked;
}

/**
 * Runs one action at a time. Returns { isBusy, action(label, testid, work, note) }.
 *   ready():   whether an action may start now
 *   started(): redraws once the page is busy
 *   failed(error, note): shows why `work` threw
 *   settled(): redraws after each action, whether it worked or not
 */
export function pageActions({ ready, started, failed, settled }) {
  let busy = false;
  const action = (label, testid, work, note) => {
    const el = button(label, async () => {
      if (busy || !ready()) return;
      busy = true;
      started();
      try { await work(); }
      catch (error) { recordFailure('an online page action', error); failed(error, note); }
      finally {
        busy = false;
        await settled();
      }
    }, '', testid);
    el.dataset.pageAction = '';
    return el;
  };
  return { isBusy: () => busy, action };
}

/**
 * Calls stopped() when sharing stops, hidden() when the page is hidden and left() when the
 * person moves on. The next screen can wait for storage before it is shown, so left() also runs
 * at navigation itself: a request in flight cannot outlive the screen it was made from.
 */
export function watchPage({ revision, stopped, hidden, left }) {
  const unsubscribe = sharing.subscribe((state) => { if (state.stopped || state.revision !== revision) stopped(); });
  const hide = () => { if (document.hidden) hidden(); };
  document.addEventListener('visibilitychange', hide);
  window.addEventListener('hashchange', left);
  onLeave(() => {
    left();
    unsubscribe();
    document.removeEventListener('visibilitychange', hide);
    window.removeEventListener('hashchange', left);
  });
}

/**
 * Endings for a page with a chosen file and a HashBin connection. Withdrawing consent drops the
 * connection. Leaving, hiding or stopping sharing also clears what was chosen and ends the page.
 *   invalidate(): drops the connection
 *   clear():      forgets chosen files and pasted text
 *   approving():  whether DBA's approval tab is open, which hides this page
 *   closed():     runs first when the person moves on
 */
export function watchFilePage({ controller, revision, consent, status, invalidate, clear, update, approving, closed }) {
  const leave = () => { controller.abort(); invalidate(); clear(); update(); };
  consent.addEventListener('change', () => { if (!consent.checked) invalidate(); update(); });
  onLeave(closed);
  watchPage({
    revision, left: leave,
    stopped() { leave(); status.textContent = 'Sharing is stopped. Reopen this page before connecting again.'; },
    hidden() { if (!approving()) leave(); },
  });
}
