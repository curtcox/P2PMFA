import { vi } from 'vitest';
import { DISCLOSURES } from '../../app/js/disclosures.js';
import { createSharingControls } from '../../app/js/sharing.js';

export function providerFixture(transport) {
  const values = new Map(), journal = [];
  // Test-only consent. Bundled app statements still have no supported remote mode.
  const statement = structuredClone(DISCLOSURES.find(item => item.feature === 'circle-alerts'));
  statement.panel.modes = ['own-account'];
  const controls = createSharingControls({ statements: [statement], events: new EventTarget(),
    storage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) },
    record: async entry => journal.push(structuredClone(entry)),
  });
  controls.allow('circle-alerts', 'own-account', controls.state().revision);
  const authorize = vi.fn(async () => 'Bearer invented-test-token');
  return { controls, journal, authorize, transport: vi.fn(transport) };
}

export const signal = () => new AbortController().signal;
export const ndjson = rows => new Response(rows.map(row => JSON.stringify(row)).join('\n'), { headers: { 'Content-Type': 'application/x-ndjson' } });
