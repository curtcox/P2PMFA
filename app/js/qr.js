/**
 * QR codes for in-person pairing, on Fragment Kit's encoder and scanner (the browser's own reader
 * where it has one, jsQR otherwise). The scanner loads with the app, so opening the camera
 * never waits on another file, even offline.
 */
import { decodeQr } from '../vendor/fragment-kit/src/qr/decoder.js';
import { encodeQr } from '../vendor/fragment-kit/src/qr/encode.js';
import { QrScanner } from '../vendor/fragment-kit/src/qr/scan.js';

/** The module matrix for text: matrix[row][col] is true for dark. */
export function qrMatrix(text) {
  const qr = encodeQr(text, { ecc: 'M' });
  if (!qr) throw new Error('This is too long for a QR code.');
  return qr.modules;
}

/** An SVG element showing the QR code, with a four-module quiet zone. */
export function qrSvg(text, label) {
  const matrix = qrMatrix(text);
  const n = matrix.length;
  const size = n + 8;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  svg.setAttribute('class', 'qr');
  svg.setAttribute('shape-rendering', 'crispEdges');
  const bg = document.createElementNS(ns, 'rect');
  bg.setAttribute('width', String(size));
  bg.setAttribute('height', String(size));
  bg.setAttribute('fill', '#fff');
  svg.append(bg);
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (matrix[r][c]) d += `M${c + 4} ${r + 4}h1v1h-1z`;
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', '#000');
  svg.append(path);
  return svg;
}

/**
 * Starts the camera in `video` and calls onText for each new QR code until stopped.
 * Returns a stop function. Throws with a plain message if there is no camera.
 */
export async function startScanner(video, onText, { signal } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use the camera here.');
  const aborted = () => new DOMException('The camera was stopped.', 'AbortError');
  if (signal?.aborted) throw aborted();
  // Our codes are always dark on light. Trying the inverse too would halve the speed on older phones.
  const decode = ({ data, width, height }) => decodeQr(data, width, height, { inversionAttempts: 'dontInvert' })?.data || null;
  // A frame that fails to decode is normal, so frame errors are dropped.
  const stop = await new QrScanner({ decode }).fromCamera(video, { signal, continuous: true, onResult: text => { onText(text); }, onError: () => {} });
  if (signal?.aborted) throw aborted(); // The kit has already stopped the camera.
  return stop;
}
