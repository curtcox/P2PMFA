import { webcrypto } from 'node:crypto';
import { expect } from '@playwright/test';

const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const { subtle } = webcrypto;
const bytes = (text) => Buffer.from(text, 'base64url');
const number = (value) => { const out = Buffer.alloc(4); out.writeUInt32BE(value); return out; };

/** Opens a report as its owner would: a compact JWE, ECDH-ES with A256GCM (RFC 7518 §4.6). */
async function openSealed(privateKey, sealed) {
  const [header, , iv, body, tag] = sealed.split('.'), { epk } = JSON.parse(bytes(header));
  const shared = await subtle.deriveBits({ name: 'ECDH', public: await subtle.importKey('jwk', epk, CURVE, false, []) }, privateKey, 256);
  const alg = Buffer.from('A256GCM');
  const hash = await subtle.digest('SHA-256', Buffer.concat([number(1), Buffer.from(shared), number(alg.length), alg, number(0), number(0), number(256)]));
  const key = await subtle.importKey('raw', hash, 'AES-GCM', false, ['decrypt']);
  const plain = await subtle.decrypt({ name: 'AES-GCM', iv: bytes(iv), additionalData: Buffer.from(header) }, key, Buffer.concat([bytes(body), bytes(tag)]));
  return Buffer.from(plain).toString();
}

/**
 * A stand-in for the relay, and a copy of the app whose owner has turned reports on. `reports` holds
 * each report opened, `requests` every request that left the app's own address. `reply` may be
 * replaced: 'ok', 'lost' (it arrives, but no answer comes) or 'taken' (that number arrived before).
 */
export async function reportsRelay(context, { origin = 'http://localhost:8710' } = {}) {
  const pair = await subtle.generateKey(CURVE, true, ['deriveBits']), { kty, crv, x, y } = await subtle.exportKey('jwk', pair.publicKey);
  const relay = { reports: [], requests: [], reply: 'ok' }, topic = '@example/app-reports';
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' };
  context.on('request', (request) => { if (!/^(blob:|data:|http:\/\/localhost:8710\/)/.test(request.url())) relay.requests.push(request.url()); });
  await context.route('**/js/reports-config.js', (route) => route.fulfill({ contentType: 'text/javascript',
    body: `export const PROBLEM_REPORTS = ${JSON.stringify({ origin, topic, key: { kty, crv, x, y }, days: 30 })};` }));
  await context.route('https://subetha.us/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const { id, sealed, topic: sentTo, device } = request.postDataJSON();
    if (relay.reply === 'taken') return route.fulfill({ status: 409, headers, json: { error: 'conflict' } });
    relay.reports.push({ url: request.url(), topic: sentTo, device, headers: request.headers(), text: await openSealed(pair.privateKey, sealed) });
    if (relay.reply === 'lost') return route.abort('connectionreset');
    return route.fulfill({ status: 201, headers, json: { id, expires: Math.floor(Date.now() / 1000) + 30 * 86400 } });
  });
  return relay;
}

export const reportDialog = (page) => page.locator('[data-subetha-report="dialog"]');
export const reportOffer = (page) => page.locator('[data-subetha-report="offer"]');

/** Presses Send and checks that what arrived is exactly what was on the screen. */
export async function sendShownReport(page, relay) {
  const dialog = reportDialog(page), shown = await dialog.locator('pre').textContent(), before = relay.reports.length;
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(dialog.getByRole('heading', { name: 'Report sent' })).toBeVisible();
  expect(relay.reports).toHaveLength(before + 1);
  expect(relay.reports.at(-1).text).toBe(shown);
  await dialog.getByRole('button', { name: 'Close' }).click();
  return JSON.parse(shown);
}
