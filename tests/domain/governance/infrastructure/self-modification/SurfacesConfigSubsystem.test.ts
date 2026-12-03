import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SurfacesConfigSubsystem } from '../../../../../src/domain/governance/infrastructure/self-modification/subsystems/SurfacesConfigSubsystem.js';
import {
  getSurfacePreferences,
  isPrismUiEnabled,
  setPrismUiEnabled,
  setSurfacePreferencesFileOverride,
} from '../../../../../src/domain/surface/application/services/SurfacePreferencesStore.js';

describe('SurfacesConfigSubsystem', () => {
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-surfaces-prefs-'));
    setSurfacePreferencesFileOverride(path.join(tempDir, 'surface-preferences.json'));
  });

  afterEach(() => {
    setSurfacePreferencesFileOverride(null);
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('defaults prismUiEnabled to true and persists natural toggle via set_prism_ui', () => {
    const subsystem = new SurfacesConfigSubsystem();
    expect(isPrismUiEnabled()).toBe(true);
    expect(subsystem.describe().state).toEqual(
      expect.objectContaining({ prismUiEnabled: true }),
    );

    const disableResult = subsystem.apply({ action: 'set_prism_ui', enabled: false });
    expect(disableResult).toEqual(
      expect.objectContaining({ success: true, action: 'set_prism_ui', prismUiEnabled: false }),
    );
    expect(isPrismUiEnabled()).toBe(false);
    expect(getSurfacePreferences().prismUiEnabled).toBe(false);

    const resetResult = subsystem.apply({ action: 'reset' });
    expect(resetResult).toEqual(
      expect.objectContaining({ success: true, action: 'reset', prismUiEnabled: true }),
    );
    expect(isPrismUiEnabled()).toBe(true);
  });

  it('validates input and supports snapshot/restore', () => {
    const subsystem = new SurfacesConfigSubsystem();
    expect(subsystem.validate({}).ok).toBe(false);
    expect(subsystem.validate({ action: 'set_prism_ui', enabled: 'nope' }).ok).toBe(false);
    expect(subsystem.validate({ action: 'unknown' }).ok).toBe(false);

    setPrismUiEnabled(false);
    const snap = subsystem.snapshot();
    setPrismUiEnabled(true);
    expect(isPrismUiEnabled()).toBe(true);

    subsystem.restore(snap);
    expect(isPrismUiEnabled()).toBe(false);
  });
});
