import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import {
  ProviderResolutionLadderService,
  ProviderResolutionError,
} from '../../../../../src/domain/providers/application/services/ProviderResolutionLadderService.js';
import { ProviderSelectionError } from '../../../../../src/domain/providers/application/services/ProviderOperationSelection.js';

describe('ProviderResolutionLadderService (operation-scoped characterization)', () => {
  const ladder = new ProviderResolutionLadderService();
  let workspace: string;

  beforeEach(() => {
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-provider-selection-'));
  });

  afterEach(() => {
    fs.rmSync(workspace, { recursive: true, force: true });
  });

  const writeYaml = (content: string): void => {
    fs.writeFileSync(path.join(workspace, 'zavorth.yml'), content, 'utf8');
  };

  it('resolves a text selection declared in yaml (short form)', () => {
    writeYaml([
      'agent:',
      '  providers:',
      '    text: gemini/gemini-2.5-pro',
      '',
    ].join('\n'));

    const resolved = ladder.resolveProvider({
      env: { GEMINI_API_KEY: 'test-gemini-key' },
      cwd: workspace,
    });

    expect(resolved.providerId).toBe('gemini');
    expect(resolved.modelId).toBe('gemini-2.5-pro');
    expect(resolved.source).toBe('config');
    expect(resolved.operation).toBe('text');
    expect(resolved.override).toBe(false);
  });

  it('resolves a text selection declared in yaml (expanded form)', () => {
    writeYaml([
      'agent:',
      '  providers:',
      '    text:',
      '      provider: gemini',
      '      model: gemini-2.5-pro',
      '',
    ].join('\n'));

    const resolved = ladder.resolveProvider({
      env: { GEMINI_API_KEY: 'test-gemini-key' },
      cwd: workspace,
    });

    expect(resolved.providerId).toBe('gemini');
    expect(resolved.modelId).toBe('gemini-2.5-pro');
    expect(resolved.source).toBe('config');
  });

  it('lets a per-operation CLI override beat the yaml selection', () => {
    writeYaml([
      'agent:',
      '  providers:',
      '    text: gemini/gemini-2.5-pro',
      '',
    ].join('\n'));

    const resolved = ladder.resolveProvider({
      env: { DEEPSEEK_API_KEY: 'test-deepseek-key' },
      cwd: workspace,
      cliProviderByOperation: { text: 'deepseek' },
      cliModelByOperation: { text: 'deepseek-chat' },
    });

    expect(resolved.providerId).toBe('deepseek');
    expect(resolved.modelId).toBe('deepseek-chat');
    expect(resolved.source).toBe('cli');
    expect(resolved.override).toBe(true);
  });

  it('does not reuse the text selection for image', () => {
    writeYaml([
      'agent:',
      '  providers:',
      '    text: gemini/gemini-2.5-pro',
      '',
    ].join('\n'));

    expect(() => ladder.resolveProvider({
      operation: 'image',
      env: { GEMINI_API_KEY: 'test-gemini-key' },
      cwd: workspace,
    })).toThrow(ProviderResolutionError);
  });

  it('resolves an image override independently from text', () => {
    writeYaml([
      'agent:',
      '  providers:',
      '    text: deepseek/deepseek-chat',
      '',
    ].join('\n'));

    const resolved = ladder.resolveProvider({
      operation: 'image',
      env: { GEMINI_API_KEY: 'test-gemini-key' },
      cwd: workspace,
      cliProviderByOperation: { image: 'gemini' },
      cliModelByOperation: { image: 'gemini-2.5-flash' },
    });

    expect(resolved.providerId).toBe('gemini');
    expect(resolved.modelId).toBe('gemini-2.5-flash');
    expect(resolved.operation).toBe('image');
    expect(resolved.source).toBe('cli');
  });

  it('applies a model-only CLI override to the yaml provider', () => {
    writeYaml([
      'agent:',
      '  providers:',
      '    text: gemini/gemini-2.5-pro',
      '',
    ].join('\n'));

    const resolved = ladder.resolveProvider({
      env: { GEMINI_API_KEY: 'test-gemini-key' },
      cwd: workspace,
      cliModel: 'gemini-2.5-flash',
    });

    expect(resolved.providerId).toBe('gemini');
    expect(resolved.modelId).toBe('gemini-2.5-flash');
    expect(resolved.source).toBe('config');
    expect(resolved.override).toBe(true);
  });

  it('ignores the legacy providers.default: auto sentinel', () => {
    writeYaml([
      'providers:',
      '  default: auto',
      '',
    ].join('\n'));

    expect(() => ladder.resolveProvider({
      env: {},
      cwd: workspace,
    })).toThrow(ProviderResolutionError);
  });

  it('rejects conflicting provider overrides for the same operation', () => {
    expect(() => ladder.resolveProvider({
      env: { GEMINI_API_KEY: 'test-gemini-key' },
      cwd: workspace,
      cliProvider: 'gemini',
      cliProviderByOperation: { text: 'deepseek' },
    })).toThrow(expect.objectContaining<Partial<ProviderSelectionError>>({
      code: 'INVALID_SELECTION',
    }));
  });

  it('fails closed when the yaml model is not declared', () => {
    writeYaml([
      'agent:',
      '  providers:',
      '    text: gemini/not-a-real-model',
      '',
    ].join('\n'));

    expect(() => ladder.resolveProvider({
      env: { GEMINI_API_KEY: 'test-gemini-key' },
      cwd: workspace,
    })).toThrow(expect.objectContaining<Partial<ProviderSelectionError>>({
      code: 'MODEL_NOT_DECLARED',
    }));
  });

  it('fails closed when the provider has no declared default model', () => {
    writeYaml([
      'agent:',
      '  providers:',
      '    text: ollama',
      '',
    ].join('\n'));

    expect(() => ladder.resolveProvider({
      env: {},
      cwd: workspace,
    })).toThrow(expect.objectContaining<Partial<ProviderSelectionError>>({
      code: 'MODEL_REQUIRED',
    }));
  });
});
