import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { resolveUserProviderSelection } from '../../../../src/domain/ecosystem/application/UserSelectionResolver.js';
import { logger } from '../../../../src/logger.js';

function makeProjectRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-user-selection-'));
}

function writePreference(root: string, preference: Record<string, unknown>): void {
  const runtimeDir = path.join(root, 'data', 'runtime');
  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.writeFileSync(
    path.join(runtimeDir, 'provider-selection-preferences.json'),
    `${JSON.stringify(preference, null, 2)}\n`,
    'utf8',
  );
}

describe('UserSelectionResolver model precedence honesty', () => {
  let warnSpy: jest.Spied<typeof logger.warn>;
  let warnMessages: string[];
  let projectRoot: string;

  beforeEach(() => {
    projectRoot = makeProjectRoot();
    warnMessages = [];
    warnSpy = jest.spyOn(logger, 'warn').mockImplementation((message) => {
      warnMessages.push(String(message));
    });
  });

  afterEach(() => {
    warnSpy.mockRestore();
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  it('serves ZAVORTH_MODEL_ID when no preference file exists (never shadowed)', () => {
    const selection = resolveUserProviderSelection({
      projectRoot,
      env: { LLM_PROVIDER: 'kimi', ZAVORTH_MODEL_ID: 'env-model-c' },
    });
    expect(selection.modelId).toBe('env-model-c');
    expect(warnMessages).toHaveLength(0);
  });

  it('warns when the preferences file modelId shadows ZAVORTH_MODEL_ID (env-provider branch)', () => {
    writePreference(projectRoot, { providerId: 'kimi', modelId: 'stale-model-a' });
    const selection = resolveUserProviderSelection({
      projectRoot,
      env: { LLM_PROVIDER: 'kimi', ZAVORTH_MODEL_ID: 'fresh-model-a' },
    });

    // Precedence itself is unchanged: the preference still wins, but loudly.
    expect(selection.modelId).toBe('stale-model-a');
    expect(selection.providerId).toBe('kimi');
    const shadow = warnMessages.find((m) => m.includes('overrides ZAVORTH_MODEL_ID'));
    expect(shadow).toBeDefined();
    expect(shadow).toContain('stale-model-a');
    expect(shadow).toContain('fresh-model-a');
  });

  it('warns on the preference-file branch too when modelIds diverge', () => {
    writePreference(projectRoot, { providerId: 'kimi', modelId: 'stale-model-b' });
    const selection = resolveUserProviderSelection({
      projectRoot,
      env: { ZAVORTH_MODEL_ID: 'fresh-model-b' },
    });

    expect(selection.source).toBe('preference');
    expect(selection.providerId).toBe('kimi');
    expect(selection.modelId).toBe('stale-model-b');
    expect(warnMessages.some((m) => m.includes('overrides ZAVORTH_MODEL_ID') && m.includes('fresh-model-b'))).toBe(true);
  });

  it('does not warn when the preference file and env agree on the model', () => {
    writePreference(projectRoot, { providerId: 'kimi', modelId: 'same-model-d' });
    const selection = resolveUserProviderSelection({
      projectRoot,
      env: { ZAVORTH_MODEL_ID: 'same-model-d' },
    });

    expect(selection.modelId).toBe('same-model-d');
    expect(warnMessages).toHaveLength(0);
  });

  it('keeps env model resolution when the preference file has no modelId', () => {
    writePreference(projectRoot, { providerId: 'kimi' });
    const selection = resolveUserProviderSelection({
      projectRoot,
      env: { LLM_PROVIDER: 'kimi', ZAVORTH_MODEL_ID: 'env-model-e' },
    });

    expect(selection.modelId).toBe('env-model-e');
    expect(warnMessages).toHaveLength(0);
  });
});
