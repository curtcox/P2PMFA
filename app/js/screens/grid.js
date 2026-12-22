/**
 * Paper code sheets for people without a smartphone (spec §7). This phone keeps the sheet's
 * secret and remembers which cells were used; the other person keeps the printed sheet.
 */
import { COLUMNS, finishSquare, getSheet, giveSquare, isUsed, listSheets, makeSheet, pickSquare, retireSheet, ROWS, square, SQUARES, squaresLeft, squareWords } from '../paper-sheets.js';
import { back, button, formatDate, go, h, link, mount, note, wordsBlock } from '../ui.js';
import { missingGridScreen, unknownLinkScreen } from './not-found.js';

export async function gridScreen(id, action) {
  if (!id) return action === undefined ? listScreen() : action === 'new' ? newGrid() : unknownLinkScreen();
  const grid = await getSheet(id);
  if (!grid) return missingGridScreen();
  const screens = { print: printScreen, check: checkThem, give: giveCell, view: viewScreen };
  if (action === undefined) return viewScreen(grid);
  return Object.hasOwn(screens, action) ? screens[action](grid) : unknownLinkScreen();
}

async function listScreen() {
  const grids = await listSheets();
  mount('Paper sheets', back(),
    h('h1', {}, 'Paper code sheets'),
    h('p', {}, 'For someone who does not use a smartphone. You print a sheet of word pairs for them and keep it next to their phone. This app knows the same words.'),
    grids.length && h('ul', { class: 'pairs' }, ...grids.map((g) => h('li', {},
      h('a', { href: `#/grid/${g.id}`, class: 'pair-link', testid: `grid-${g.name}` }, h('strong', {}, g.name), h('small', {}, `${squaresLeft(g)} of ${SQUARES} left`))))),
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
      const { id } = await makeSheet(name);
      go(`#/grid/${id}/print`);
    }, 'primary', 'grid-create'));
}

async function viewScreen(grid) {
  const left = squaresLeft(grid);
  mount(grid.name, back('#/grid'),
    h('h1', {}, grid.name),
    h('p', { testid: 'grid-left' }, `Sheet ${grid.id}. ${left} of ${SQUARES} squares left.`),
    left <= 6 && note('This sheet is nearly used up. Print a new one and give it to them in person.', 'warn'),
    h('div', { class: 'actions' },
      left > 0 && link(`${grid.name} called me: check them`, `#/grid/${grid.id}/check`, 'primary', 'grid-check'),
      left > 0 && link(`${grid.name} asked me for a square`, `#/grid/${grid.id}/give`, '', 'grid-give'),
      link('Print the sheet again', `#/grid/${grid.id}/print`, 'quiet', 'grid-print')),
    h('h2', {}, 'Finished with this sheet?'),
    button('Retire this sheet', async () => {
      await retireSheet(grid.id);
      go('#/grid');
    }, 'quiet', 'grid-retire'));
}

async function checkThem(grid) {
  const asked = pickSquare(grid);
  const words = await squareWords(grid, asked);
  const done = (result) => async () => {
    await finishSquare(grid, asked, result);
    mount('Checked', h('h1', { testid: result === 'verified' ? 'verified' : 'slow-down' }, result === 'verified' ? 'The words matched' : 'Slow down'),
      h('p', {}, result === 'verified'
        ? `Ask them to cross out square ${asked.name}.`
        : `Do not send money or codes on this call. Hang up and call ${grid.name} back on the number you already have.`),
      link('Done', `#/grid/${grid.id}`, 'primary', 'done'));
  };
  mount('Check', back(`#/grid/${grid.id}`),
    h('h1', {}, `Ask ${grid.name} to read square`),
    h('p', { class: 'cell', testid: 'grid-cell' }, `Row ${ROWS[asked.row]}, column ${COLUMNS[asked.column]}`),
    h('p', { class: 'label' }, 'They should say:'),
    wordsBlock(words, 'expected-words'),
    h('div', { class: 'actions' },
      button('Same words', done('verified'), 'primary', 'same'),
      button('Different words', done('failed'), '', 'different'),
      button('They could not find it', done('unanswered'), '', 'unanswered')));
}

function giveCell(grid) {
  const rowSel = h('select', { testid: 'give-row', 'aria-label': 'Row' }, ...ROWS.map((r) => h('option', { value: r }, r)));
  const colSel = h('select', { testid: 'give-col', 'aria-label': 'Column' }, ...COLUMNS.map((c) => h('option', { value: String(c) }, String(c))));
  const out = h('div');
  mount('Give a square', back(`#/grid/${grid.id}`),
    h('h1', {}, 'Which square did they ask for?'),
    h('div', { class: 'row' }, h('label', {}, 'Row', rowSel), h('label', {}, 'Column', colSel)),
    button('Show the words', async () => {
      const asked = square(ROWS.indexOf(rowSel.value), COLUMNS.indexOf(Number(colSel.value)));
      const words = await giveSquare(grid, asked);
      if (!words) {
        out.replaceChildren(note(`Square ${asked.name} was already used. Ask them for a square that is not crossed out.`, 'warn'));
        return;
      }
      out.replaceChildren(h('p', {}, `Read these to them. They cross out ${asked.name}.`), wordsBlock(words, 'give-words'), link('Done', `#/grid/${grid.id}`, 'primary', 'done'));
    }, 'primary', 'give-show'),
    out);
}

async function printScreen(grid) {
  const cell = async (one) => {
    const used = isUsed(grid, one);
    return h('td', { class: used ? 'used' : '' }, used ? 'used' : (await squareWords(grid, one)).join(' '));
  };
  const rows = await Promise.all(ROWS.map(async (name, r) =>
    h('tr', {}, h('th', { scope: 'row' }, name), ...await Promise.all(COLUMNS.map((_, c) => cell(square(r, c)))))));
  mount('Print sheet',
    h('div', { class: 'no-print' }, back(`#/grid/${grid.id}`), h('h1', {}, 'Print this sheet'),
      h('p', {}, 'Print it, give it to them in person, and ask them to keep it by the phone. Do not photograph it or send it.'),
      button('Print', () => window.print(), 'primary', 'print')),
    h('section', { class: 'sheet', testid: 'sheet' },
      h('h2', {}, `Code sheet for ${grid.name}`),
      h('p', {}, `Sheet ${grid.id}. Made ${formatDate(grid.created)}.`),
      h('table', { class: 'grid' },
        h('thead', {}, h('tr', {}, h('th', {}), ...COLUMNS.map((c) => h('th', { scope: 'col' }, String(c))))),
        h('tbody', {}, ...rows)),
      h('ol', { class: 'rules' },
        h('li', {}, 'If someone calls saying they are family and asks for money, a code or help: ask them for a square, like "row B, column 3". They must read you the two words in it.'),
        h('li', {}, 'If they call you and ask YOU to read a square: hang up and call them back on the number you already have first.'),
        h('li', {}, 'Cross out each square after it is used. Never use a square twice.'),
        h('li', {}, 'Wrong words, or no words? Hang up. Call back on the number you already have. Tell someone you trust.'))));
}
