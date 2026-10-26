import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { runConfig, configFileForProfile } from '../../src/presentation/cli/ZavorthCliBackupConfigNamespace.js';

describe('Zavorth CLI - Scoped config.show by Profile', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-config-show-test-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // cleanup safety
    }
  });

  it('renders scoped configuration for default profile with ToolExposurePolicy display', async () => {
    const result = await runConfig(tempDir, ['show']);

    expect(result).toBeDefined();
    const typedResult = result as unknown as {
      lines: string[];
      profile: string;
      schemaValid: boolean;
      config: Record<string, unknown>;
    };

    expect(typedResult.profile).toBe('default');
    expect(typedResult.lines.some((l: string) => l.includes("Profile 'default'"))).toBe(true);
    expect(typedResult.lines.some((l: string) => l.includes('Tool Exposure:'))).toBe(true);
    expect(typedResult.schemaValid).toBe(true);
  });

  it('renders scoped configuration for named profile and redacts sensitive credentials', async () => {
    const profile = 'tenant-engineering';
    const profileConfigFile = configFileForProfile(tempDir, profile);
    fs.mkdirSync(path.dirname(profileConfigFile), { recursive: true });

    // Seed a custom config for this tenant with a secret key
    const customConfig = {
      version: 2,
      profile: { id: profile, mode: 'strict' },
      provider: { name: 'anthropic', model: 'claude-3-5-sonnet-20241022', apiKey: 'sk-ant-supersecrettoken12345' },
      trust: { approvalMode: 'paranoid', sandboxDefault: 'docker', redactSecrets: true, toolExposureMode: 'governed' },
      requirements: [],
    };
    fs.writeFileSync(profileConfigFile, JSON.stringify(customConfig, null, 2), 'utf8');

    const result = await runConfig(tempDir, ['show', '--profile', profile]);

    const typedResult = result as unknown as {
      lines: string[];
      profile: string;
      schemaValid: boolean;
      config: { provider?: { apiKey?: string } };
    };

    expect(typedResult.profile).toBe(profile);
    expect(typedResult.lines.some((l: string) => l.includes(`Profile '${profile}'`))).toBe(true);
    expect(typedResult.lines.some((l: string) => l.includes('Sandbox Default: docker'))).toBe(true);
    expect(typedResult.lines.some((l: string) => l.includes('Approval Mode: paranoid'))).toBe(true);

    // Verify secret redaction
    expect(typedResult.config.provider?.apiKey).toBe('***');
  });
});
