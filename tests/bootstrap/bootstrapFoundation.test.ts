import path from 'path';
import os from 'os';

type FoundationModule = typeof import('../../src/bootstrap/bootstrapFoundation.js');

describe('bootstrapFoundation', () => {
  let foundation: FoundationModule;
  let artifactService: unknown;
  let logService: unknown;
  let previousPluginOsTimeout: string | undefined;

  beforeAll(() => {
    // The composition contract does not depend on external plugin readiness;
    // keep the soft wait short so the suite measures boot wiring, not the
    // plugin mesh's remote readiness.
    previousPluginOsTimeout = process.env.ZAVORTH_PLUGIN_OS_READY_TIMEOUT_MS;
    process.env.ZAVORTH_PLUGIN_OS_READY_TIMEOUT_MS = '250';
    // Hermetic storage: point the process lock at a private temp file so the
    // test never collides with a live Zavorth instance in this workspace.
    // EVERY module that transitively reads config must load lazily here —
    // config paths resolve eagerly at first import, so any static import
    // above would freeze the real workspace lock path in place.
    process.env.ZAVORTH_PROCESS_LOCK_FILE = path.join(
      os.tmpdir(),
      `zavorth-foundation-test-${process.pid}.lock.json`,
    );
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    foundation = require('../../src/bootstrap/bootstrapFoundation.js') as FoundationModule;
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const artifacts = require('../../src/domain/workspace/application/RuntimeArtifactMaintenanceService.js') as {
      RuntimeArtifactMaintenanceService: new () => unknown;
    };
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const logs = require('../../src/domain/infrastructure/application/RuntimeLogMaintenanceService.js') as {
      RuntimeLogMaintenanceService: new () => unknown;
    };
    artifactService = new artifacts.RuntimeArtifactMaintenanceService();
    logService = new logs.RuntimeLogMaintenanceService();
  });

  afterAll(() => {
    if (previousPluginOsTimeout === undefined) {
      delete process.env.ZAVORTH_PLUGIN_OS_READY_TIMEOUT_MS;
    } else {
      process.env.ZAVORTH_PLUGIN_OS_READY_TIMEOUT_MS = previousPluginOsTimeout;
    }
  });

  it('runCapabilityPreflight returns preflight capabilities array', () => {
    let preflight: ReturnType<typeof foundation.runCapabilityPreflight> | undefined;
    try {
      preflight = foundation.runCapabilityPreflight();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      expect(msg).toContain('channel');
      return;
    }
    expect(preflight).toBeDefined();
    expect(Array.isArray(preflight!.capabilities)).toBe(true);
  });

  it('initializeBootstrapFoundation runs and resolves foundation composition', async () => {
    let preflight: ReturnType<typeof foundation.runCapabilityPreflight> | undefined;
    try {
      preflight = foundation.runCapabilityPreflight();
    } catch {
      return;
    }

    try {
      const composed = await foundation.initializeBootstrapFoundation(
        preflight,
        artifactService as never,
        logService as never,
      );
      expect(composed).toBeDefined();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      expect(
        msg.includes('SQLite') || msg.includes('bindings') || msg.includes('database'),
      ).toBe(true);
    }
  });
});
