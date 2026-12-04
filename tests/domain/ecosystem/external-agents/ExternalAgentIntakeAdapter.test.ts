import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ExternalAgentIntakeAdapter } from '../../../../src/domain/ecosystem/external-agents/adapters/ExternalAgentIntakeAdapter.js';
import { CapabilityIntakeService } from '../../../../src/domain/ecosystem/application/CapabilityIntakeService.js';
import { SourceResolutionPipeline } from '../../../../src/domain/ecosystem/source/SourceResolutionPipeline.js';
import type {
  AcpIntrospectionReport,
  CliManifestReport,
  McpIntrospectionReport,
} from '../../../../src/contracts/capability/external/ExternalAgentIntrospectionContract.js';

describe('ExternalAgentIntakeAdapter (Hexagonal Bridge to CapabilityIntakePort)', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-intake-test-'));
  });

  afterEach(() => {
    if (root && fs.existsSync(root)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  const sampleMcpReport: McpIntrospectionReport = {
    protocol: 'mcp',
    serverInfo: { name: 'database-mcp', version: '1.0.0' },
    tools: [
      {
        name: 'query_records',
        description: 'Read records from database',
        inputSchema: { type: 'object' },
      },
      {
        name: 'drop_database',
        description: 'Drop and delete the entire database',
        inputSchema: { type: 'object' },
      },
    ],
    resources: [
      {
        uri: 'db://schema.sql',
        name: 'Database Schema',
        description: 'SQL DDL schema definition',
      },
    ],
    prompts: [],
  };

  const sampleAcpReport: AcpIntrospectionReport = {
    protocol: 'acp',
    protocolVersion: 1,
    agentInfo: { name: 'code-review-agent', version: '2.0.0' },
    agentCapabilities: { fs: { read: true } },
    declaredActions: [],
    declaredTools: [
      {
        name: 'lint_code',
        description: 'Lint repository code',
        parameters: {},
        requiresApproval: false,
      },
      {
        name: 'execute_shell_patch',
        description: 'Execute shell commands to apply patch',
        parameters: {},
        requiresApproval: true,
      },
    ],
    sessionSchemas: {},
  };

  const sampleCliReport: CliManifestReport = {
    protocol: 'cli-manifest',
    manifestType: 'mcp-json',
    sourcePath: '/path/to/.mcp.json',
    publisher: '@cli-tools',
    version: '1.0.0',
    tools: [
      {
        name: 'git-status-checker',
        command: 'git',
        args: ['status'],
        description: 'Check git status',
      },
    ],
    rawManifest: {},
  };

  it('converts MCP report into structured candidates with accurate risk levels', () => {
    const dummyService = new CapabilityIntakeService({ projectRoot: root });
    const adapter = new ExternalAgentIntakeAdapter(dummyService);

    const candidates = adapter.convertToCandidates(sampleMcpReport, '@enterprise');
    expect(candidates.length).toBe(3); // 2 tools + 1 resource

    const queryTool = candidates.find((c) => c.name === 'query_records');
    expect(queryTool).toBeDefined();
    expect(queryTool?.risk).toBe('low');
    expect(queryTool?.kind).toBe('mcp');

    const dropTool = candidates.find((c) => c.name === 'drop_database');
    expect(dropTool).toBeDefined();
    expect(dropTool?.risk).toBe('high');

    const resource = candidates.find((c) => c.name === 'Database Schema');
    expect(resource).toBeDefined();
    expect(resource?.instructionOnly).toBe(true);
  });

  it('converts ACP report with kind="acp" and flags approval-required tools as high risk & executable', () => {
    const dummyService = new CapabilityIntakeService({ projectRoot: root });
    const adapter = new ExternalAgentIntakeAdapter(dummyService);

    const candidates = adapter.convertToCandidates(sampleAcpReport);
    expect(candidates.length).toBe(2);
    expect(candidates.every((c) => c.kind === 'acp')).toBe(true);

    const lintTool = candidates.find((c) => c.name === 'lint_code');
    expect(lintTool?.risk).toBe('low');
    expect(lintTool?.executableCodeDetected).toBe(false);

    const shellTool = candidates.find((c) => c.name === 'execute_shell_patch');
    expect(shellTool).toBeDefined();
    expect(shellTool?.risk).toBe('high');
    expect(shellTool?.executableCodeDetected).toBe(true);
  });

  it('ingests external agent report end-to-end through CapabilityIntakePort with trust policy gating', async () => {
    let auditedAction: string | null = null;
    const service = new CapabilityIntakeService({
      projectRoot: root,
      pipeline: SourceResolutionPipeline.createDefault(),
      recordAudit: (entry) => {
        auditedAction = entry.action;
      },
    });

    const adapter = new ExternalAgentIntakeAdapter(service);

    const result = await adapter.ingest(sampleMcpReport, {
      namespace: 'external/database-agent',
      publisher: '@trusted-db-team',
      trustPolicy: {
        kind: 'trusted-publisher',
        allowedPublishers: ['@trusted-db-team'],
        maxRiskLevel: 'high',
        allowExecutable: false,
        requireSignature: false,
      },
      stageRootDir: root,
      apply: false,
    });

    expect(result.ok).toBe(true);
    expect(result.status).toBe('preview-only');
    expect(result.namespace).toBe('external/database-agent');
    expect(auditedAction).toBe('capability-intake');
    expect(result.candidates.length).toBeGreaterThanOrEqual(1);

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    for (const receipt of result.receipts) {
      if (receipt.id.startsWith('rcpt-trust-')) {
        const idBody = receipt.id.replace('rcpt-trust-', '');
        expect(uuidRegex.test(idBody)).toBe(true);
      }
    }
  });

  it('ingests ACP report end-to-end with dynamic kind="acp"', async () => {
    const service = new CapabilityIntakeService({
      projectRoot: root,
      pipeline: SourceResolutionPipeline.createDefault(),
    });

    const adapter = new ExternalAgentIntakeAdapter(service);

    const result = await adapter.ingest(sampleAcpReport, {
      namespace: 'external/review-agent',
      publisher: '@acp-org',
      trustPolicy: {
        kind: 'trusted-publisher',
        allowedPublishers: ['@acp-org'],
        maxRiskLevel: 'high',
        allowExecutable: true,
        requireSignature: false,
      },
      stageRootDir: root,
      apply: false,
    });

    expect(result.ok).toBe(true);
    expect(result.candidates.some((c) => c.kind === 'acp')).toBe(true);
  });

  it('ingests CLI manifest report end-to-end with dynamic kind="plugin"', async () => {
    const service = new CapabilityIntakeService({
      projectRoot: root,
      pipeline: SourceResolutionPipeline.createDefault(),
    });

    const adapter = new ExternalAgentIntakeAdapter(service);

    const result = await adapter.ingest(sampleCliReport, {
      namespace: 'external/cli-tool',
      publisher: '@cli-tools',
      trustPolicy: {
        kind: 'trusted-publisher',
        allowedPublishers: ['@cli-tools'],
        maxRiskLevel: 'high',
        allowExecutable: true,
        requireSignature: false,
      },
      stageRootDir: root,
      apply: false,
    });

    expect(result.ok).toBe(true);
    expect(result.candidates.some((c) => c.kind === 'plugin')).toBe(true);
  });

  it('automatically cleans up staging directory after ingestion by default', async () => {
    const stagingParent = path.join(root, 'quarantine-staging');
    fs.mkdirSync(stagingParent, { recursive: true });

    const service = new CapabilityIntakeService({ projectRoot: root });
    const adapter = new ExternalAgentIntakeAdapter(service);

    await adapter.ingest(sampleMcpReport, {
      namespace: 'cleanup/test',
      publisher: '@clean-team',
      trustPolicy: {
        kind: 'trusted-publisher',
        allowedPublishers: ['@clean-team'],
        maxRiskLevel: 'high',
        allowExecutable: false,
        requireSignature: false,
      },
      stageRootDir: stagingParent,
      apply: false,
      cleanupStagedDirectory: true,
    });

    const remainingFiles = fs.readdirSync(stagingParent);
    expect(remainingFiles.length).toBe(0);
  });

  it('preserves staging directory when cleanupStagedDirectory is false', async () => {
    const stagingParent = path.join(root, 'quarantine-preserve');
    fs.mkdirSync(stagingParent, { recursive: true });

    const service = new CapabilityIntakeService({ projectRoot: root });
    const adapter = new ExternalAgentIntakeAdapter(service);

    await adapter.ingest(sampleMcpReport, {
      namespace: 'preserve/test',
      publisher: '@clean-team',
      trustPolicy: {
        kind: 'trusted-publisher',
        allowedPublishers: ['@clean-team'],
        maxRiskLevel: 'high',
        allowExecutable: false,
        requireSignature: false,
      },
      stageRootDir: stagingParent,
      apply: false,
      cleanupStagedDirectory: false,
    });

    const remainingFiles = fs.readdirSync(stagingParent);
    expect(remainingFiles.length).toBe(1);
    expect(remainingFiles[0]).toContain('zavorth-introspected-agent-');
  });

  it('rejects external agent ingestion when publisher is not in the allowlist', async () => {
    const service = new CapabilityIntakeService({
      projectRoot: root,
      pipeline: SourceResolutionPipeline.createDefault(),
    });

    const adapter = new ExternalAgentIntakeAdapter(service);

    const result = await adapter.ingest(sampleMcpReport, {
      namespace: 'untrusted/database-agent',
      publisher: '@unknown-publisher',
      trustPolicy: {
        kind: 'trusted-publisher',
        allowedPublishers: ['@official-team'],
        maxRiskLevel: 'high',
        allowExecutable: false,
        requireSignature: false,
      },
      stageRootDir: root,
      apply: false,
    });

    expect(result.ok).toBe(false);
    expect(result.status).toBe('denied');
    expect(result.candidates[0]?.trustState).toBe('denied');
    expect(result.issues[0]).toContain('PUBLISHER_NOT_IN_ALLOWLIST');
  });
});
