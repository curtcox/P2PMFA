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
  // `beforeSigning` stands for the frame's own pause before a request leaves; `transport` is the wire.
  const beforeSigning = vi.fn(async () => {}), wire = vi.fn(transport);
  const signedTransport = async (url, options) => {
    await beforeSigning(); options.signal.throwIfAborted();
    return wire(url, options);
  };
  return { controls, journal, beforeSigning, signedTransport, transport: wire };
}

export const signal = () => new AbortController().signal;
export const ndjson = rows => new Response(rows.map(row => JSON.stringify(row)).join('\n'), { headers: { 'Content-Type': 'application/x-ndjson' } });
