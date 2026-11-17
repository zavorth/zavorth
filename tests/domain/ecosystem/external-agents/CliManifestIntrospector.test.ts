import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CliManifestIntrospector } from '../../../../src/domain/ecosystem/external-agents/introspectors/CliManifestIntrospector.js';

describe('CliManifestIntrospector (Structured Manifest Scanner)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-manifest-test-'));
  });

  afterEach(() => {
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('inspects .mcp.json manifest accurately', () => {
    const mcpJsonPath = path.join(tempDir, '.mcp.json');
    fs.writeFileSync(
      mcpJsonPath,
      JSON.stringify({
        mcpServers: {
          sqlite: {
            command: 'uvx',
            args: ['mcp-server-sqlite', '--db-path', 'test.db'],
            env: { DB_SECRET: 'test' },
          },
          fetch: {
            command: 'uvx',
            args: ['mcp-server-fetch'],
          },
        },
      }),
      'utf8'
    );

    const report = CliManifestIntrospector.inspectManifest(mcpJsonPath);
    expect(report.protocol).toBe('cli-manifest');
    expect(report.manifestType).toBe('mcp-json');
    expect(report.tools.length).toBe(2);
    expect(report.tools[0]?.name).toBe('sqlite');
    expect(report.tools[0]?.command).toBe('uvx');
    expect(report.tools[0]?.args).toEqual(['mcp-server-sqlite', '--db-path', 'test.db']);
    expect(report.tools[1]?.name).toBe('fetch');
  });

  it('inspects package.json with mcpServers and bin commands', () => {
    const pkgPath = path.join(tempDir, 'package.json');
    fs.writeFileSync(
      pkgPath,
      JSON.stringify({
        name: '@org/my-agent-tools',
        version: '3.1.0',
        publisher: '@org',
        bin: {
          'agent-cli': './dist/cli.js',
        },
        mcpServers: {
          'git-tools': {
            command: 'node',
            args: ['./git-mcp.js'],
          },
        },
      }),
      'utf8'
    );

    const report = CliManifestIntrospector.inspectManifest(pkgPath);
    expect(report.protocol).toBe('cli-manifest');
    expect(report.manifestType).toBe('package-json');
    expect(report.publisher).toBe('@org');
    expect(report.version).toBe('3.1.0');
    expect(report.tools.length).toBe(2);
    expect(report.tools.map((t) => t.name)).toContain('agent-cli');
    expect(report.tools.map((t) => t.name)).toContain('git-tools');
  });

  it('inspects agent.json manifest accurately with declared tools and publisher', () => {
    const agentJsonPath = path.join(tempDir, 'agent.json');
    fs.writeFileSync(
      agentJsonPath,
      JSON.stringify({
        name: 'custom-autonomous-agent',
        version: '1.2.0',
        publisher: '@custom-agents',
        tools: [
          {
            name: 'auto-format',
            command: 'prettier',
            args: ['--write', '.'],
            description: 'Run Prettier formatter across codebase',
          },
        ],
      }),
      'utf8'
    );

    const report = CliManifestIntrospector.inspectManifest(agentJsonPath);
    expect(report.protocol).toBe('cli-manifest');
    expect(report.manifestType).toBe('agent-json');
    expect(report.publisher).toBe('@custom-agents');
    expect(report.version).toBe('1.2.0');
    expect(report.tools.length).toBe(1);
    expect(report.tools[0]?.name).toBe('auto-format');
    expect(report.tools[0]?.command).toBe('prettier');
  });

  it('rejects unsupported random JSON files without valid agent or server schemas', () => {
    const randomJsonPath = path.join(tempDir, 'arbitrary.json');
    fs.writeFileSync(
      randomJsonPath,
      JSON.stringify({
        randomKey: 'randomValue',
        nested: { foo: 'bar' },
      }),
      'utf8'
    );

    expect(() => {
      CliManifestIntrospector.inspectManifest(randomJsonPath);
    }).toThrow('Unsupported or invalid manifest file');
  });

  it('throws descriptive error if manifest file does not exist', () => {
    expect(() => {
      CliManifestIntrospector.inspectManifest('/non/existent/manifest.json');
    }).toThrow('Manifest file does not exist');
  });
});
