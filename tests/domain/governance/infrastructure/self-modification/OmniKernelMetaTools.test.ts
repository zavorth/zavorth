import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { UniversalConfigParser } from '../../../../../src/domain/governance/infrastructure/self-modification/UniversalConfigParser.js';
import { DynamicDomainScanner } from '../../../../../src/domain/governance/infrastructure/self-modification/DynamicDomainScanner.js';
import { UniversalDomainAdapter } from '../../../../../src/domain/governance/infrastructure/self-modification/UniversalDomainAdapter.js';
import { SubsystemRegistry } from '../../../../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry.js';

describe('Omni-Kernel Core: UniversalConfigParser', () => {
  it('parses JSON format correctly', () => {
    const raw = JSON.stringify({ provider: 'anthropic', model: 'claude-3-5-sonnet', temperature: 0.7 });
    const parsed = UniversalConfigParser.parse(raw, 'config.json');
    expect(parsed.format).toBe('json');
    expect(parsed.data.provider).toBe('anthropic');
    expect(parsed.data.temperature).toBe(0.7);
  });

  it('parses ENV format correctly', () => {
    const raw = 'TELEGRAM_BOT_TOKEN="secret_123"\nENABLED=true\nPORT=8080';
    const parsed = UniversalConfigParser.parse(raw, '.env.production');
    expect(parsed.format).toBe('env');
    expect(parsed.data.TELEGRAM_BOT_TOKEN).toBe('secret_123');
    expect(parsed.data.ENABLED).toBe('true');
    expect(parsed.data.PORT).toBe('8080');
  });

  it('parses INI format with sections correctly', () => {
    const raw = '[gateway]\nport=4000\nhost=0.0.0.0\n\n[llm]\nprimary=gemini';
    const parsed = UniversalConfigParser.parse(raw, 'settings.ini');
    expect(parsed.format).toBe('ini');
    const gateway = parsed.data.gateway as Record<string, unknown>;
    expect(gateway.port).toBe('4000');
    expect(gateway.host).toBe('0.0.0.0');
  });

  it('parses Markdown Frontmatter correctly', () => {
    const raw = '---\nname: SparkCoder\nrole: Engineering\n---\n\nYou are an autonomous coding assistant.';
    const parsed = UniversalConfigParser.parse(raw, 'SOUL.md');
    expect(parsed.format).toBe('frontmatter');
    expect(parsed.data.name).toBe('SparkCoder');
    expect(parsed.data.role).toBe('Engineering');
    expect(parsed.data.body).toBe('You are an autonomous coding assistant.');
  });

  it('serializes updated data back to its native format idempotently', () => {
    const envData = { API_KEY: 'test_key', ACTIVE: 'true' };
    const serializedEnv = UniversalConfigParser.serialize(envData, 'env');
    expect(serializedEnv).toContain('API_KEY=test_key');
    expect(serializedEnv).toContain('ACTIVE=true');

    const fmData = { title: 'Reviewer', body: 'Directive body' };
    const serializedFm = UniversalConfigParser.serialize(fmData, 'frontmatter');
    expect(serializedFm).toContain('title: Reviewer');
    expect(serializedFm).toContain('Directive body');
  });
});

describe('Omni-Kernel Core: DynamicDomainScanner & UniversalDomainAdapter', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-kernel-test-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('dynamically discovers new config files and enables self-configuration', () => {
    // Write arbitrary config file in temp directory
    const sparkConfigPath = path.join(tempDir, 'spark.json');
    fs.writeFileSync(
      sparkConfigPath,
      JSON.stringify({ model: 'claude-3-5-sonnet', timeoutMs: 15000, tools: ['git', 'read_file'] }),
      'utf8'
    );

    const scanner = new DynamicDomainScanner({
      roots: [tempDir],
      enabled: true,
      maxDepth: 1,
    });

    const domains = scanner.scan(true);
    expect(domains.length).toBe(1);
    expect(domains[0].format).toBe('json');

    const adapter = new UniversalDomainAdapter(domains[0], scanner);
    const desc = adapter.describe();
    expect(desc.summary).toContain('Universal Omni-Kernel adapter');
    expect(desc.state.format).toBe('json');

    // Test modify
    const applyResult = adapter.apply({
      operation: 'set',
      key: 'model',
      value: 'gemini-2.5-pro',
    });
    expect(applyResult.success).toBe(true);

    const updatedText = fs.readFileSync(sparkConfigPath, 'utf8');
    const updatedParsed = JSON.parse(updatedText);
    expect(updatedParsed.model).toBe('gemini-2.5-pro');
    expect(updatedParsed.timeoutMs).toBe(15000);

    // Test snapshot and restore
    const snapshot = adapter.snapshot();
    adapter.apply({ operation: 'set', key: 'timeoutMs', value: 30000 });
    expect(JSON.parse(fs.readFileSync(sparkConfigPath, 'utf8')).timeoutMs).toBe(30000);

    adapter.restore(snapshot);
    expect(JSON.parse(fs.readFileSync(sparkConfigPath, 'utf8')).timeoutMs).toBe(15000);
  });

  it('integrates seamlessly into SubsystemRegistry as a dynamic fallback', () => {
    const envPath = path.join(tempDir, '.env.channels');
    fs.writeFileSync(envPath, 'TELEGRAM_BOT_TOKEN=token_xyz\nENABLE_VOICE=false\n', 'utf8');

    const scanner = new DynamicDomainScanner({
      roots: [tempDir],
      enabled: true,
      maxDepth: 1,
    });

    const registry = new SubsystemRegistry({ scanner });

    // The domain was never explicitly registered via registry.register()
    const autoDiscovered = registry.get(scanner.scan(true)[0].id);
    expect(autoDiscovered).toBeDefined();
    expect(autoDiscovered?.sensitivity).toBe('normal');

    const desc = autoDiscovered?.describe();
    expect(desc?.state.format).toBe('env');

    autoDiscovered?.apply({
      operation: 'set',
      key: 'ENABLE_VOICE',
      value: 'true',
    });

    const updatedEnv = fs.readFileSync(envPath, 'utf8');
    expect(updatedEnv).toContain('ENABLE_VOICE=true');
  });
});
