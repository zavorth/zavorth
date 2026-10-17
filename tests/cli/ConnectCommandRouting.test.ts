import { isZavorthLiveNamespaceCommand } from '../../src/presentation/cli/ZavorthCliLiveNamespaces.js';
import { PUBLIC_COMMANDS } from '../../src/presentation/cli/ZavorthCliCommandRuntime.js';

/**
 * Locks the `connect` dispatch contract: the physical connector suite
 * (including the WhatsApp QR pairing flow) is dispatched by the ops
 * launcher slice before the live-namespace check, so the live namespace
 * machinery must never claim the command again and the public command
 * catalog must list it.
 */
describe('connect command routing', () => {
  it('is not stolen by the live namespace set', () => {
    expect(isZavorthLiveNamespaceCommand('connect')).toBe(false);
  });

  it('is listed as a public command', () => {
    expect(PUBLIC_COMMANDS.includes('connect')).toBe(true);
  });
});
