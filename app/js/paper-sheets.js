/** Paper code sheets (spec §7): the sheet's key and which squares were used stay on this device. */
import { randomBytes } from './core/bytes.js';
import * as P from './core/protocol.js';
import { addHistory, deleteGrid, getGrid, listGrids, putGrid, updateGrid } from './store.js';

export { deleteGrid as retireSheet, getGrid as getSheet, listGrids as listSheets };

export const ROWS = Object.freeze([...P.GRID_ROWS]);
export const COLUMNS = Object.freeze(Array.from({ length: P.GRID_COLS }, (_, i) => i + 1));
export const SQUARES = ROWS.length * COLUMNS.length;

/** One square: its row and column numbers from 0, and its name, such as B3. */
export const square = (row, column) => ({ row, column, name: P.cellName(row, column) });
const allSquares = () => ROWS.flatMap((_, row) => COLUMNS.map((_c, column) => square(row, column)));

export const squareWords = (sheet, { row, column }) => P.gridCell(sheet.key, row, column);
export const squaresLeft = (sheet) => SQUARES - sheet.used.length;
export const isUsed = (sheet, { name }) => sheet.used.includes(name);

export async function makeSheet(name) {
  const raw = randomBytes(32);
  const key = await P.importHmac(raw);
  raw.fill(0);
  const sheet = { id: await P.gridId(key), name, key, used: [], created: Date.now() };
  await putGrid(sheet);
  return sheet;
}

/** A square not used yet, chosen at random. */
export function pickSquare(sheet) {
  const unused = allSquares().filter((one) => !isUsed(sheet, one));
  return unused[crypto.getRandomValues(new Uint32Array(1))[0] % unused.length];
}

const record = (sheet, { name }, result) => addHistory({ pairId: `grid:${sheet.id}`, kind: 'grid', result, drill: false, cell: name });
const cross = (sheet, { name }) => updateGrid(sheet.id, (saved) => {
  if (saved.used.includes(name)) return false;
  saved.used.push(name);
  return true;
});

/** Records a square they were asked to read, and crosses it out here. */
export async function finishSquare(sheet, one, result) {
  await cross(sheet, one);
  await record(sheet, one, result);
}

/** The words for a square they asked for, or null if it was used before. Crosses it out here first. */
export async function giveSquare(sheet, one) {
  if (!await cross(sheet, one)) return null;
  await record(sheet, one, 'answered');
  return squareWords(sheet, one);
}
