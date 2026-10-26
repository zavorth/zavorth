import { describe, expect, test } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ServiceRegistry } from '../../../src/bootstrap/ServiceRegistry.js';
import { CompanionModeServiceToken } from '../../../src/bootstrap/companionModeServiceToken.js';
import { CompanionModeService } from '../../../src/domain/channels/companion/application/services/CompanionModeService.js';
import { CompanionModeCommandDescriptor } from '../../../src/domain/execution/infrastructure/commands/builtin/CompanionModeCommandDescriptor.js';

describe('CompanionModeCommandDescriptor registry resolution (U0)', () => {
  test('the /companion command drives the registered, bus-wired service instance', async () => {
    const storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-companion-registry-'));
    try {
      const emitted: Array<{ type: string; payload?: Record<string, unknown> }> = [];
      const bus = {
        emit: (type: string, payload?: Record<string, unknown>): void => {
          emitted.push({ type, payload });
        },
      };
      const registered = new CompanionModeService({ storageRoot, bus });

      ServiceRegistry.registerOnce(CompanionModeServiceToken, () => registered);
      const descriptor = new CompanionModeCommandDescriptor();

      const result = await descriptor.execute({ _: ['on'] });

      expect(result.success).toBe(true);
      expect(result.formattedOutput).toContain('Thea companion mode: ACTIVE');
      expect(registered.snapshot().state).toBe('active');
      expect(emitted.length).toBeGreaterThan(0);
      const transition = emitted[emitted.length - 1];
      expect(transition.type).toBe('agent.companion.mode');
      expect(transition.payload).toMatchObject({ from: 'off', to: 'active' });
    } finally {
      fs.rmSync(storageRoot, { recursive: true, force: true });
    }
  });
});
