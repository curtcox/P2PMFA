/**
 * QR codes for in-person pairing: drawing (qrcode-generator) and scanning with the camera
 * (BarcodeDetector where the browser has it, jsQR otherwise). Both libraries are vendored.
 */
import qrcode from '../vendor/qrcode.mjs';

/** The module matrix for text: matrix[row][col] is true for dark. */
export function qrMatrix(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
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

let jsQRPromise = null;
function loadJsQR() {
  if (globalThis.jsQR) return Promise.resolve(globalThis.jsQR);
  jsQRPromise ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('../vendor/jsQR.js', import.meta.url).href;
    script.onload = () => resolve(globalThis.jsQR);
    script.onerror = () => reject(new Error('Could not load the QR reader.'));
    document.head.append(script);
  });
  return jsQRPromise;
}

async function makeDetector() {
  if ('BarcodeDetector' in globalThis) {
    try {
      const formats = await globalThis.BarcodeDetector.getSupportedFormats();
      if (formats.includes('qr_code')) {
        const detector = new globalThis.BarcodeDetector({ formats: ['qr_code'] });
        return async (video) => (await detector.detect(video))[0]?.rawValue || null;
      }
    } catch {
      // Fall through to jsQR.
    }
  }
  const jsQR = await loadJsQR();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return async (video) => {
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return null;
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(video, 0, 0, w, h);
    const found = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
    return found?.data || null;
  };
}

/**
 * Starts the camera in `video` and calls onText for each QR code until stopped.
 * Returns a stop function. Throws with a plain message if there is no camera.
 */
export async function startScanner(video, onText, { signal } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use the camera here.');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    signal?.removeEventListener('abort', stop);
    for (const track of stream.getTracks()) track.stop();
    if (video.srcObject === stream) video.srcObject = null;
  };
  const checkAbort = () => { if (stopped || signal?.aborted) throw new DOMException('The camera was stopped.', 'AbortError'); };
  try {
    checkAbort();
    signal?.addEventListener('abort', stop, { once: true });
    video.srcObject = stream;
    video.setAttribute('playsinline', '');
    video.muted = true;
    await video.play();
    checkAbort();
    const detect = await makeDetector();
    checkAbort();
    const tick = async () => {
      if (stopped) return;
      try {
        const text = await detect(video);
        if (text && !stopped) onText(text);
      } catch {
        // A frame that fails to decode is normal.
      }
      if (!stopped) setTimeout(tick, 150);
    };
    tick();
    return stop;
  } catch (error) {
    stop();
    throw error;
  }
}
