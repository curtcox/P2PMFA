import { describe, expect, it, vi } from 'vitest';
import { pairingKeys } from '../../app/js/screens/pair.js';

const failure = name => new DOMException('Invented failure', name);

describe('pairing keys', () => {
  it('tries again when the browser fails to make a key', async () => {
    const create = vi.fn().mockRejectedValueOnce(failure('OperationError')).mockResolvedValue('keys');
    expect(await pairingKeys(create)).toBe('keys');
    expect(create).toHaveBeenCalledTimes(2);
  });
  it('asks for a newer browser only when X25519 is not supported', async () => {
    const create = vi.fn().mockRejectedValue(failure('NotSupportedError'));
    expect(await pairingKeys(create)).toBe(null);
    expect(create).toHaveBeenCalledTimes(1);
  });
  it('stops after five failures with a plain message', async () => {
    const create = vi.fn().mockRejectedValue(failure('OperationError'));
    await expect(pairingKeys(create)).rejects.toThrow('could not make a pairing key');
    expect(create).toHaveBeenCalledTimes(5);
  });
});
