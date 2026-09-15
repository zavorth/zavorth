import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { DeclarativeWireSchemaCompiler } from '../../src/services/providers/interview/DeclarativeWireSchemaCompiler.js';
import type { DeclarativeWireSchema } from '../../src/services/providers/interview/ProbeObservationContract.js';
import { ProviderFactory } from '../../src/providers/ProviderFactory.js';

describe('DeclarativeWireSchemaCompiler', () => {
  const compiler = new DeclarativeWireSchemaCompiler();
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-wire-test-'));
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('extracts nested properties via extractPath', () => {
    const payload = {
      choices: [
        {
          message: {
            content: 'Hello from nested object',
          },
        },
      ],
      output: {
        text: 'Direct output text',
      },
      topLevel: 'simple string',
    };

    expect(DeclarativeWireSchemaCompiler.extractPath(payload, 'choices[0].message.content')).toBe(
      'Hello from nested object',
    );
    expect(DeclarativeWireSchemaCompiler.extractPath(payload, 'choices.0.message.content')).toBe(
      'Hello from nested object',
    );
    expect(DeclarativeWireSchemaCompiler.extractPath(payload, 'output.text')).toBe('Direct output text');
    expect(DeclarativeWireSchemaCompiler.extractPath(payload, 'topLevel')).toBe('simple string');
    expect(DeclarativeWireSchemaCompiler.extractPath(payload, 'non.existent.path')).toBeUndefined();
  });

  it('compiles a DeclarativeWireSchema into a typed Door 2 plugin on disk', async () => {
    const schema: DeclarativeWireSchema = {
      id: 'custom-private-llm',
      label: 'Custom Private LLM',
      baseUrl: 'http://127.0.0.1:8000',
      defaultModel: 'private-v1',
      requestMapping: {
        chatEndpoint: '/api/generate',
        promptField: 'input_messages',
        modelField: 'model_name',
        extraBody: { temperature: 0.7 },
      },
      responseMapping: {
        contentField: 'result.generated_text',
      },
      authHeader: 'x-custom-auth: {key}',
    };

    const targetDir = path.join(tempDir, 'plugins', 'providers', 'custom-private-llm');

    // Compile with skipHarness for unit test file generation check
    const result = await compiler.compileAndRegister(schema, {
      targetDir,
      skipHarness: true,
    });

    expect(result.registered).toBe(true);
    expect(result.providerId).toBe('custom-private-llm');
    expect(fs.existsSync(result.manifestPath)).toBe(true);
    expect(fs.existsSync(result.entrypointPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(result.manifestPath, 'utf8'));
    expect(manifest.id).toBe('custom-private-llm');
    expect(manifest.provenance).toContain('DeclarativeWireSchemaCompiler');

    const entrypoint = fs.readFileSync(result.entrypointPath, 'utf8');
    // Contract: the generated plugin is self-contained — it must not import
    // from repo source paths (src/ would not resolve outside this checkout).
    expect(entrypoint).not.toMatch(/from\s+['"][^'"]*src\//);
    expect(entrypoint).toContain('export default');
    expect(entrypoint).toContain('createProvider');
    expect(entrypoint).toContain('input_messages');
    expect(entrypoint).toContain('result.generated_text');

    const moduleUrl = `file:///${result.entrypointPath.replace(/\\/g, '/')}`;
    const probeScript = `import(${JSON.stringify(moduleUrl)}).then((m)=>console.log(
      (m.default && m.default.manifest && typeof m.default.createProvider==='function')
        ? 'probe-ok' : 'probe-bad'
    )).catch((e)=>{ console.error('plugin import failed:', e && e.message); process.exit(42); })`;
    const proof = execFileSync(
      process.execPath,
      ['--input-type=module', '--eval',
        `import(${moduleUrl}).then((m)=>console.log(
          (m.default && m.default.manifest && typeof m.default.createProvider==='function')
            ? 'probe-ok' : 'probe-bad'
        )).catch((e)=>{ console.error('plugin import failed:', e && e.message); process.exit(42); })`],
      { encoding: 'utf8' },
    );
    expect(proof).toContain('probe-ok');

    // Provider is registered in factory
    const providerInstance = ProviderFactory.create('custom-private-llm');
    expect(providerInstance).toBeDefined();
    expect(providerInstance.name).toBe('custom-private-llm');
  });
});
