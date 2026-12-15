/**
 * Shown when an address opens nothing here (PRINCIPLES.md §5.3: an invalid link fails visibly).
 * The address is never repeated on screen, because whoever wrote the link chose its text.
 */
import { back, h, link, mount, note } from '../ui.js';

const toStart = () => link('Go to the start', '#/', 'primary', 'not-found-home');

export const unknownLinkScreen = () => mount('Link not recognized',
  h('h1', { testid: 'not-found' }, 'This link was not recognized'),
  h('p', {}, 'It does not open anything in this app. It may be mistyped, cut short, or meant for a newer version.'),
  h('p', {}, 'Nothing on this device was changed.'),
  note('If someone sent you this link and is hurrying you, slow down. Call them back on a number you already have.'),
  h('div', { class: 'actions' }, toStart(), link('Slow down: pause this call or message', '#/slow-down', '', 'not-found-slow-down')));

export const missingPairScreen = () => mount('Not found', back(),
  h('h1', { testid: 'not-found' }, 'That pair is not on this device'), toStart());

export const missingGridScreen = () => mount('Not found', back('#/grid'),
  h('h1', { testid: 'not-found' }, 'That paper sheet is not on this device'),
  link('See the sheets on this device', '#/grid', 'primary'));
