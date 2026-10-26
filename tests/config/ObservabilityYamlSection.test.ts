import {
  loadObservabilityYaml,
  resolveDebugEnabled,
  resolveDebugFlag,
  selectRawNumber,
  selectRawString,
} from '../../src/shared/config/observabilityGate.js';
import { ZavorthYamlSchema } from '../../src/shared/config/zavorthYaml.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('zavorth.yml observability section', () => {
  it('parses debug flags and log tunables', () => {
    const parsed = ZavorthYamlSchema.parse({
      observability: {
        debug: true,
        debugBoot: false,
        logLevel: 'debug',
        logRetentionDays: 14,
        runtimeLogRotationMaxFiles: 9,
      },
    });
    expect(parsed.observability?.debug).toBe(true);
    expect(parsed.observability?.debugBoot).toBe(false);
    expect(parsed.observability?.logLevel).toBe('debug');
    expect(parsed.observability?.logRetentionDays).toBe(14);
    expect(parsed.observability?.runtimeLogRotationMaxFiles).toBe(9);
  });

  it('rejects non-boolean debug and non-positive numbers', () => {
    expect(() => ZavorthYamlSchema.parse({ observability: { debug: 'yes' } })).toThrow();
    expect(() => ZavorthYamlSchema.parse({ observability: { logRetentionDays: 0 } })).toThrow();
  });
});

describe('resolveDebugEnabled precedence', () => {
  it('orders argv over yaml over env over default', () => {
    expect(
      resolveDebugEnabled({ yamlDebug: false, env: { ZAVORTH_DEBUG: '1' }, argvDebug: true }),
    ).toEqual({ enabled: true, source: 'argv' });
    expect(
      resolveDebugEnabled({ yamlDebug: true, env: {}, argvDebug: false }),
    ).toEqual({ enabled: true, source: 'yaml' });
    expect(
      resolveDebugEnabled({ yamlDebug: false, env: { ZAVORTH_DEBUG: '1' }, argvDebug: false }),
    ).toEqual({ enabled: false, source: 'yaml' });
    expect(resolveDebugEnabled({ env: { ZAVORTH_DEBUG: '1' } })).toEqual({
      enabled: true,
      source: 'env-deprecated',
    });
    expect(resolveDebugEnabled({ env: {} })).toEqual({ enabled: false, source: 'default' });
  });

  it('keeps strict 1 semantics for the deprecated env (no silent expansion)', () => {
    expect(resolveDebugEnabled({ env: { ZAVORTH_DEBUG: 'true' } })).toEqual({
      enabled: false,
      source: 'default',
    });
    expect(resolveDebugEnabled({ env: { ZAVORTH_DEBUG: 'yes' } })).toEqual({
      enabled: false,
      source: 'default',
    });
  });
});

describe('resolveDebugFlag strictness', () => {
  it('accepts yaml boolean and strict env 1 only', () => {
    expect(
      resolveDebugFlag({ yamlValue: true, envVar: 'X', yamlKey: 'x' }),
    ).toEqual({ enabled: true, source: 'yaml' });
    expect(
      resolveDebugFlag({ envValue: '1', envVar: 'X', yamlKey: 'x' }),
    ).toEqual({ enabled: true, source: 'env-deprecated' });
    expect(
      resolveDebugFlag({ envValue: 'true', envVar: 'X', yamlKey: 'x' }),
    ).toEqual({ enabled: false, source: 'default' });
  });
});

describe('selectRawString/selectRawNumber', () => {
  it('prefers yaml, falls back to env, then null', () => {
    expect(selectRawString({ yamlValue: 'json', envValue: 'text', envVar: 'X', yamlKey: 'x' })).toEqual({
      value: 'json',
      source: 'yaml',
    });
    expect(selectRawString({ envValue: 'text', envVar: 'X', yamlKey: 'x' })).toEqual({
      value: 'text',
      source: 'env-deprecated',
    });
    expect(selectRawString({ envVar: 'X', yamlKey: 'x' })).toEqual({ value: null, source: 'default' });
  });

  it('validates positive integers and floors floats', () => {
    expect(selectRawNumber({ yamlValue: 14.9, envVar: 'X', yamlKey: 'x' })).toEqual({
      value: 14,
      source: 'yaml',
    });
    expect(selectRawNumber({ yamlValue: 0, envVar: 'X', yamlKey: 'x' })).toEqual({
      value: null,
      source: 'default',
    });
    expect(selectRawNumber({ envValue: 'abc', envVar: 'X', yamlKey: 'x' })).toEqual({
      value: null,
      source: 'default',
    });
  });
});

describe('loadObservabilityYaml', () => {
  it('returns empty object for a project root without a section', async () => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-obs-yaml-'));
    try {
      expect(loadObservabilityYaml(root)).toEqual({});
    } finally {
      try {
        await fs.promises.rm(root, { recursive: true, force: true });
      } catch {
        // Ignore cleanup error
      }
    }
  });
});
