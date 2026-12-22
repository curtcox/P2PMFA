/** Visible sign-in through the actual pinned DBA frame and local approval page. No invented replies. */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { audience } from '../app/js/services.js';

/** Connects one screen and reports the grants DBA asked the person to approve, or null when a saved approval covers it. */
export async function signInWithDba(device, prefix, connected = 'Connected.') {
  const { page } = device, status = page.getByTestId(`${prefix}-status`);
  const frame = page.frameLocator('iframe[title="DBA device approval"]');
  const consent = frame.getByRole('heading', { name: `Connect to ${audience('dba')}?` });
  const state = async () => (await status.innerText()).includes(connected) ? 'connected' : await consent.isVisible() ? 'consent' : 'waiting';
  await page.getByTestId(prefix === 'alert' ? 'alert-dba-connect' : `${prefix}-connect-dba`).click();
  await expect.poll(state, { timeout: 30000 }).not.toBe('waiting');
  if (await state() === 'connected') return null;
  const grants = await approve(device);
  await expect(status).toContainText(connected, { timeout: 30000 });
  return grants;
}

async function approve(device) {
  const opened = device.context.waitForEvent('page');
  await device.page.frameLocator('iframe[title="DBA device approval"]').getByRole('button', { name: `Review on ${audience('dba')}…` }).click();
  const popup = await opened;
  const name = popup.getByLabel('Local account name'), form = popup.locator('#approve-form');
  await expect(name.or(form).first()).toBeVisible();
  if (await name.isVisible()) {
    await name.fill(device.dbaAccount);
    await popup.getByRole('button', { name: 'Use local account', exact: true }).click();
  }
  await expect(popup.locator('#requested-by')).toContainText(new URL(device.page.url()).origin);
  await expect(popup.locator('#price')).not.toBeEmpty();
  const grants = JSON.parse(await popup.locator('textarea[name="grants"]').inputValue());
  device.approvals = (device.approvals || 0) + 1;
  device.approvalName = `P2PMFA ${device.name} browser ${device.approvals}`;
  await popup.getByLabel('Device name').fill(device.approvalName);
  await popup.getByRole('button', { name: /^Approve for/ }).click();
  await expect(popup.getByRole('heading', { name: 'Approved', exact: true })).toBeVisible();
  // The owner's latest approval page stays open; it is the same signed-in dashboard.
  await device.dashboard?.close(); device.dashboard = popup;
  return grants;
}

/** `routes` are [actions, topic] pairs, in the order the app asks for them. */
export function assertGrants(grants, routes, dollars = 0.10) {
  assert(grants, 'This step must need a visible DBA approval');
  assert.deepEqual(grants, routes.map(([actions, topic]) => ({ actions, resources: [topic], limits: { spend_usd_per_month: dollars } })),
    'The real approval must retain every saved route, its exact actions and the budget');
}
