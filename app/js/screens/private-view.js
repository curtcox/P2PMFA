/** A screen for words and proofs that clears itself when the page is hidden, locked or left. */
import { back, button, go, h, mount, onLeave } from '../ui.js';

/**
 * draw(...nodes) replaces the content only while live(): still shown, visible and at the same address.
 * @param {{ backHash: string, closed: string, restart: string }} options `restart` is the address "Start again" opens
 */
export function privateView(title, { backHash, closed, restart }) {
  const root = h('section', { class: 'link-check' }), { hash } = location;
  let active = mount(title, back(backHash), root);
  const live = () => active && !document.hidden && location.hash === hash;
  const draw = (...nodes) => { if (live()) root.replaceChildren(...nodes.filter(Boolean)); };
  const hide = () => {
    if (!document.hidden) return;
    active = false;
    // A link to the address already open would do nothing, so this asks the router to open it.
    root.replaceChildren(h('h1', {}, closed), button('Start again', () => go(restart)));
  };
  document.addEventListener('visibilitychange', hide);
  onLeave(() => { active = false; root.replaceChildren(); document.removeEventListener('visibilitychange', hide); });
  hide();
  return { draw, live };
}
