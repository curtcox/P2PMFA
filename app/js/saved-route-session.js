/** Reconnect a verified saved route without accepting new topics or subscription setup. */
import { readAlertChannel } from './alert-storage.js';
import { connectAlertProvider } from './online-alerts.js';

export async function connectSavedAlertRoute(pairId, handle, purpose, { revision, signal, dbaContainer }) {
  handle = { ...handle }; signal.throwIfAborted();
  if (!['send', 'receive'].includes(purpose)) throw new Error('Choose a saved sending or receiving route.');
  const current = await readAlertChannel(handle);
  signal.throwIfAborted();
  if (current.pairId !== pairId || !current.verified || current.providerBinding?.purpose !== purpose) throw new Error('Choose this person’s verified route in the matching direction.');
  return connectAlertProvider(pairId, current.providerBinding, { revision, signal, handle, dbaContainer,
    monthlyDollars: 0.10, foregroundOnly: true });
}
