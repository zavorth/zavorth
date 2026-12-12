import { describe, expect, it } from '@jest/globals';
import type { LogRepository } from '../../../src/shared/infrastructure/storage/LogRepository.js';
import { createBootstrapToolRuntime } from '../../../src/bootstrap/bootstrapToolRuntime.js';

function createStubLogRepo(): LogRepository {
  return {
    log: () => undefined,
  } as unknown as LogRepository;
}

describe('createBootstrapToolRuntime lazy profile boot', () => {
  it('registers core tools immediately and loads deferred families idempotently when deferNonCoreFamilies is enabled', () => {
    const runtime = createBootstrapToolRuntime(createStubLogRepo(), {
      profile: 'core',
      deferNonCoreFamilies: true,
    });
    try {
      const coreCount = runtime.toolRegistry.size;
      expect(coreCount).toBeGreaterThan(0);

      const firstLoad = runtime.ensureDeferredToolFamiliesLoaded();
      const afterCount = runtime.toolRegistry.size;
      expect(firstLoad).toBe(true);
      expect(afterCount).toBeGreaterThan(coreCount);

      const secondLoad = runtime.ensureDeferredToolFamiliesLoaded();
      expect(secondLoad).toBe(false);
      expect(runtime.toolRegistry.size).toBe(afterCount);
    } finally {
      runtime.dispose();
    }
  });
});
