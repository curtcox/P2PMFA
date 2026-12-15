/**
 * Paper code sheets for people without a smartphone (spec §7). This phone keeps the sheet's
 * secret and remembers which cells were used; the other person keeps the printed sheet.
 */
import { randomBytes } from '../core/bytes.js';
import * as P from '../core/protocol.js';
import { addHistory, deleteGrid, getGrid, listGrids, putGrid } from '../store.js';
import { back, button, formatDate, go, h, link, mount, note, wordsBlock } from '../ui.js';
import { missingGridScreen, unknownLinkScreen } from './not-found.js';

const CELLS = P.GRID_ROWS.length * P.GRID_COLS;
const allCells = () => Array.from({ length: CELLS }, (_, i) => [Math.floor(i / P.GRID_COLS), i % P.GRID_COLS]);

export async function gridScreen(id, action) {
  if (!id) return action === undefined ? listScreen() : action === 'new' ? newGrid() : unknownLinkScreen();
  const grid = await getGrid(id);
  if (!grid) return missingGridScreen();
  const screens = { print: printScreen, check: checkThem, give: giveCell, view: viewScreen };
  if (action === undefined) return viewScreen(grid);
  return Object.hasOwn(screens, action) ? screens[action](grid) : unknownLinkScreen();
}

async function listScreen() {
  const grids = await listGrids();
  mount('Paper sheets', back(),
    h('h1', {}, 'Paper code sheets'),
    h('p', {}, 'For someone who does not use a smartphone. You print a sheet of word pairs for them and keep it next to their phone. This app knows the same words.'),
    grids.length && h('ul', { class: 'pairs' }, ...grids.map((g) => h('li', {},
      h('a', { href: `#/grid/${g.id}`, class: 'pair-link', testid: `grid-${g.name}` }, h('strong', {}, g.name), h('small', {}, `${CELLS - g.used.length} of ${CELLS} left`))))),
    link('Make a new sheet', '#/grid/new', 'primary', 'grid-new'));
}

function newGrid() {
  const input = h('input', { type: 'text', maxlength: '40', testid: 'grid-name' });
  mount('New sheet', back('#/grid'),
    h('h1', {}, 'Who is the sheet for?'),
    h('label', {}, 'Their name', input),
    button('Make the sheet', async () => {
      const name = input.value.trim();
      if (!name) return input.focus();
      const raw = randomBytes(32);
      const key = await P.importHmac(raw);
      raw.fill(0);
      const id = await P.gridId(key);
      await putGrid({ id, name, key, used: [], created: Date.now() });
      go(`#/grid/${id}/print`);
    }, 'primary', 'grid-create'));
}

async function viewScreen(grid) {
  const left = CELLS - grid.used.length;
  mount(grid.name, back('#/grid'),
    h('h1', {}, grid.name),
    h('p', { testid: 'grid-left' }, `Sheet ${grid.id}. ${left} of ${CELLS} squares left.`),
    left <= 6 && note('This sheet is nearly used up. Print a new one and give it to them in person.', 'warn'),
    h('div', { class: 'actions' },
      left > 0 && link(`${grid.name} called me: check them`, `#/grid/${grid.id}/check`, 'primary', 'grid-check'),
      left > 0 && link(`${grid.name} asked me for a square`, `#/grid/${grid.id}/give`, '', 'grid-give'),
      link('Print the sheet again', `#/grid/${grid.id}/print`, 'quiet', 'grid-print')),
    h('h2', {}, 'Finished with this sheet?'),
    button('Retire this sheet', async () => {
      await deleteGrid(grid.id);
      go('#/grid');
    }, 'quiet', 'grid-retire'));
}

async function markUsed(grid, cell, result) {
  const fresh = await getGrid(grid.id);
  if (!fresh.used.includes(cell)) fresh.used.push(cell);
  await putGrid(fresh);
  await addHistory({ pairId: `grid:${grid.id}`, kind: 'grid', result, drill: false, cell });
}

async function checkThem(grid) {
  const unused = allCells().filter(([r, c]) => !grid.used.includes(P.cellName(r, c)));
  const [r, c] = unused[crypto.getRandomValues(new Uint32Array(1))[0] % unused.length];
  const cell = P.cellName(r, c);
  const words = await P.gridCell(grid.key, r, c);
  const done = (result) => async () => {
    await markUsed(grid, cell, result);
    mount('Checked', h('h1', { testid: result === 'verified' ? 'verified' : 'slow-down' }, result === 'verified' ? 'The words matched' : 'Slow down'),
      h('p', {}, result === 'verified'
        ? `Ask them to cross out square ${cell}.`
        : `Do not send money or codes on this call. Hang up and call ${grid.name} back on the number you already have.`),
      link('Done', `#/grid/${grid.id}`, 'primary', 'done'));
  };
  mount('Check', back(`#/grid/${grid.id}`),
    h('h1', {}, `Ask ${grid.name} to read square`),
    h('p', { class: 'cell', testid: 'grid-cell' }, `Row ${P.GRID_ROWS[r]}, column ${c + 1}`),
    h('p', { class: 'label' }, 'They should say:'),
    wordsBlock(words, 'expected-words'),
    h('div', { class: 'actions' },
      button('Same words', done('verified'), 'primary', 'same'),
      button('Different words', done('failed'), '', 'different'),
      button('They could not find it', done('unanswered'), '', 'unanswered')));
}

function giveCell(grid) {
  const rowSel = h('select', { testid: 'give-row', 'aria-label': 'Row' }, ...P.GRID_ROWS.split('').map((r) => h('option', { value: r }, r)));
  const colSel = h('select', { testid: 'give-col', 'aria-label': 'Column' }, ...Array.from({ length: P.GRID_COLS }, (_, i) => h('option', { value: String(i + 1) }, String(i + 1))));
  const out = h('div');
  mount('Give a square', back(`#/grid/${grid.id}`),
    h('h1', {}, 'Which square did they ask for?'),
    h('div', { class: 'row' }, h('label', {}, 'Row', rowSel), h('label', {}, 'Column', colSel)),
    button('Show the words', async () => {
      const r = P.GRID_ROWS.indexOf(rowSel.value);
      const c = Number(colSel.value) - 1;
      const cell = P.cellName(r, c);
      const fresh = await getGrid(grid.id);
      if (fresh.used.includes(cell)) {
        out.replaceChildren(note(`Square ${cell} was already used. Ask them for a square that is not crossed out.`, 'warn'));
        return;
      }
      await markUsed(grid, cell, 'answered');
      out.replaceChildren(h('p', {}, `Read these to them. They cross out ${cell}.`), wordsBlock(await P.gridCell(grid.key, r, c), 'give-words'), link('Done', `#/grid/${grid.id}`, 'primary', 'done'));
    }, 'primary', 'give-show'),
    out);
}

async function printScreen(grid) {
  const rows = [];
  for (let r = 0; r < P.GRID_ROWS.length; r++) {
    const cells = [];
    for (let c = 0; c < P.GRID_COLS; c++) {
      const used = grid.used.includes(P.cellName(r, c));
      cells.push(h('td', { class: used ? 'used' : '' }, used ? 'used' : (await P.gridCell(grid.key, r, c)).join(' ')));
    }
    rows.push(h('tr', {}, h('th', { scope: 'row' }, P.GRID_ROWS[r]), ...cells));
  }
  mount('Print sheet',
    h('div', { class: 'no-print' }, back(`#/grid/${grid.id}`), h('h1', {}, 'Print this sheet'),
      h('p', {}, 'Print it, give it to them in person, and ask them to keep it by the phone. Do not photograph it or send it.'),
      button('Print', () => window.print(), 'primary', 'print')),
    h('section', { class: 'sheet', testid: 'sheet' },
      h('h2', {}, `Code sheet for ${grid.name}`),
      h('p', {}, `Sheet ${grid.id}. Made ${formatDate(grid.created)}.`),
      h('table', { class: 'grid' },
        h('thead', {}, h('tr', {}, h('th', {}), ...Array.from({ length: P.GRID_COLS }, (_, c) => h('th', { scope: 'col' }, String(c + 1))))),
        h('tbody', {}, ...rows)),
      h('ol', { class: 'rules' },
        h('li', {}, 'If someone calls saying they are family and asks for money, a code or help: ask them for a square, like "row B, column 3". They must read you the two words in it.'),
        h('li', {}, 'If they call you and ask YOU to read a square: hang up and call them back on the number you already have first.'),
        h('li', {}, 'Cross out each square after it is used. Never use a square twice.'),
        h('li', {}, 'Wrong words, or no words? Hang up. Call back on the number you already have. Tell someone you trust.'))));
}
