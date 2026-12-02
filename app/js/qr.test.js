import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { encode } from './messages.js';
import { qrMatrix, startScanner } from './qr.js';

// The vendored file is a UMD script (loaded by a <script> tag in the app), so run it as one.
const umd = { exports: {} };
new Function('module', 'exports', readFileSync(new URL('../vendor/jsQR.js', import.meta.url), 'utf8'))(umd, umd.exports);
const jsQR = umd.exports.default || umd.exports;

function render(matrix, scale = 4) {
  const n = matrix.length + 8;
  const size = n * scale;
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix.length; c++) {
      if (!matrix[r][c]) continue;
      for (let y = 0; y < scale; y++) {
        for (let x = 0; x < scale; x++) {
          const i = (((r + 4) * scale + y) * size + (c + 4) * scale + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 0;
        }
      }
    }
  }
  return { data, size };
}

describe('QR', () => {
  it('encodes every pairing message so the vendored reader can decode it', () => {
    const msgs = [
      encode({ t: 'm1', commit: new Uint8Array(32).fill(7), name: 'A name that is quite long, forty chars!!' }),
      encode({ t: 'm2', pub: new Uint8Array(32).fill(9), nonce: new Uint8Array(16).fill(1), name: 'Grandpa Joe' }),
      encode({ t: 'm3', pub: new Uint8Array(32).fill(3), nonce: new Uint8Array(16).fill(2) }),
    ];
    for (const text of msgs) {
      const { data, size } = render(qrMatrix(text));
      expect(jsQR(data, size, size).data).toBe(text);
    }
  });
});

describe('camera cleanup', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('stops tracks when camera setup fails after permission was granted', async () => {
    const stop = vi.fn();
    const stream = { getTracks: () => [{ stop }] };
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => stream } });
    const video = { setAttribute() {}, play: async () => { throw new Error('Playback failed'); } };
    await expect(startScanner(video, () => {})).rejects.toThrow('Playback failed');
    expect(stop).toHaveBeenCalled();
    expect(video.srcObject).toBeNull();
  });

  it('stops a late permission response after leaving the pairing screen', async () => {
    const stop = vi.fn();
    let grant;
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => new Promise((resolve) => { grant = resolve; }) } });
    const controller = new AbortController();
    const video = { setAttribute: vi.fn(), play: vi.fn() };
    const pending = startScanner(video, () => {}, { signal: controller.signal });
    controller.abort();
    grant({ getTracks: () => [{ stop }] });
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(stop).toHaveBeenCalled();
    expect(video.play).not.toHaveBeenCalled();
  });
});
