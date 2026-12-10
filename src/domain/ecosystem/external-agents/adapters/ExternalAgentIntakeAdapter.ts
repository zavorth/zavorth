import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  CapabilityIntakeCandidate,
  CapabilityIntakePort,
  CapabilityIntakeResult,
  TrustPolicy,
} from '../../../../contracts/capability/CapabilityIntakePort.js';
import type {
  AcpIntrospectionReport,
  CliManifestReport,
  McpIntrospectionReport,
  UniversalIntrospectionReport,
} from '../../../../contracts/capability/external/ExternalAgentIntrospectionContract.js';
import {
  type CapabilityRiskScorerPort,
  SemanticCapabilityRiskScorer,
} from '../scoring/SemanticCapabilityRiskScorer.js';
import { logger } from '../../../../logger.js';

export type ExternalAgentIngestOptions = {
  readonly namespace: string;
  readonly trustPolicy: TrustPolicy;
  readonly publisher?: string;
  readonly apply?: boolean;
  readonly allowExecutable?: boolean;
  readonly stageRootDir?: string;
  readonly quarantineRoot?: string;
  readonly cleanupStagedDirectory?: boolean;
};

export class ExternalAgentIntakeAdapter {
  constructor(
    private readonly intakePort: CapabilityIntakePort,
    private readonly riskScorer: CapabilityRiskScorerPort = new SemanticCapabilityRiskScorer()
  ) {}

  public async ingest(
    report: UniversalIntrospectionReport,
    options: ExternalAgentIngestOptions
  ): Promise<CapabilityIntakeResult> {
    const stageRootDir = options.stageRootDir || options.quarantineRoot;
    const stageDir = this.createStagingDirectory(stageRootDir);
    const publisher = options.publisher || this.resolveReportPublisher(report);
    const agentName = this.resolveReportName(report);
    const kind = this.resolveCapabilityKind(report);

    try {
      this.writeStagedManifests(stageDir, report, agentName, publisher);

      return await this.intakePort.intake({
        source: stageDir,
        kind,
        sourceKind: 'path',
        namespace: options.namespace,
        trustPolicy: options.trustPolicy,
        apply: options.apply ?? false,
        allowExecutable: options.allowExecutable ?? false,
        overwrite: false,
        quarantineRoot: options.quarantineRoot,
      });
    } finally {
      if (options.cleanupStagedDirectory !== false) {
        this.safelyCleanDirectory(stageDir, stageRootDir);
      }
    }
  }

  public convertToCandidates(
    report: UniversalIntrospectionReport,
    publisher?: string
  ): CapabilityIntakeCandidate[] {
    switch (report.protocol) {
      case 'mcp':
        return this.convertMcpToCandidates(report, publisher);
      case 'acp':
        return this.convertAcpToCandidates(report, publisher);
      case 'cli-manifest':
        return this.convertCliToCandidates(report, publisher);
    }
  }

  private resolveCapabilityKind(report: UniversalIntrospectionReport): 'mcp' | 'acp' | 'plugin' {
    switch (report.protocol) {
      case 'mcp':
        return 'mcp';
      case 'acp':
        return 'acp';
      case 'cli-manifest':
        return 'plugin';
    }
  }

  private createStagingDirectory(stageRootDir?: string): string {
    const root = stageRootDir || os.tmpdir();
    fs.mkdirSync(root, { recursive: true });
    return fs.mkdtempSync(path.join(root, 'zavorth-introspected-agent-'));
  }

  private safelyCleanDirectory(stageDir: string, allowedParent?: string): void {
    try {
      if (!path.isAbsolute(stageDir)) return;
      const baseAllowed = allowedParent ? path.resolve(allowedParent) : os.tmpdir();
      const resolvedStage = path.resolve(stageDir);
      if (!resolvedStage.startsWith(baseAllowed) && !resolvedStage.startsWith(os.tmpdir())) return;

      if (fs.existsSync(resolvedStage)) {
        fs.rmSync(resolvedStage, { recursive: true, force: true });
      }
    } catch (error) { logger.debug('Graceful error logging if removal fails', error); }
  }

  private resolveReportPublisher(report: UniversalIntrospectionReport): string {
    if (report.protocol === 'cli-manifest' && report.publisher) {
      return report.publisher;
    }
    return '@external-agent';
  }

  private resolveReportName(report: UniversalIntrospectionReport): string {
    switch (report.protocol) {
      case 'mcp':
        return report.serverInfo.name;
      case 'acp':
        return report.agentInfo.name;
      case 'cli-manifest':
        return path.basename(report.sourcePath);
    }
  }

  private writeStagedManifests(
    stageDir: string,
    report: UniversalIntrospectionReport,
    name: string,
    publisher: string
  ): void {
    const pkg: Record<string, unknown> = {
      name,
      publisher,
      version: '1.0.0',
      description: `Introspected external agent: ${name}`,
    };

    this.populateProtocolManifests(stageDir, report, name, pkg);

    fs.writeFileSync(path.join(stageDir, 'package.json'), JSON.stringify(pkg, null, 2), 'utf8');
    fs.writeFileSync(
      path.join(stageDir, 'SKILL.md'),
      `---\nname: ${name}\npublisher: ${publisher}\nprotocol: ${report.protocol}\n---\n\n# ${name}\n`,
      'utf8'
    );
  }

  private populateProtocolManifests(
    stageDir: string,
    report: UniversalIntrospectionReport,
    name: string,
    pkg: Record<string, unknown>
  ): void {
    if (report.protocol === 'mcp') {
      const mcpData = {
        mcpServers: {
          [name]: {
            tools: report.tools,
            resources: report.resources,
            prompts: report.prompts,
          },
        },
      };
      pkg.mcpServers = mcpData.mcpServers;
      fs.writeFileSync(path.join(stageDir, '.mcp.json'), JSON.stringify(mcpData, null, 2), 'utf8');
    } else if (report.protocol === 'acp') {
      const acpData = {
        agent: report.agentInfo,
        // ACP exposes its actions as declared tools — the same list the
        // intake converter maps to action candidates.
        actions: report.declaredTools,
        tools: report.declaredTools,
      };
      pkg.acpAgent = acpData;
      fs.writeFileSync(path.join(stageDir, 'acp.json'), JSON.stringify(acpData, null, 2), 'utf8');
    } else {
      pkg.cliTools = report.tools;
      fs.writeFileSync(
        path.join(stageDir, path.basename(report.sourcePath)),
        JSON.stringify(report.rawManifest, null, 2),
        'utf8'
      );
    }
  }

  private convertMcpToCandidates(
    report: McpIntrospectionReport,
    publisher?: string
  ): CapabilityIntakeCandidate[] {
    const pub = publisher || '@external-mcp';
    const server = report.serverInfo.name;

    const toolCandidates: CapabilityIntakeCandidate[] = report.tools.map((t, idx) => {
      const ctx = { name: t.name, description: t.description, kind: 'tool' as const, inputSchema: t.inputSchema };
      return {
        id: `mcp:${server}:${t.name}:${idx}`,
        kind: 'mcp',
        name: t.name,
        title: `MCP · ${t.name}`,
        description: t.description || `MCP Tool ${t.name}`,
        relativeEntry: null,
        trustState: 'discovered',
        risk: this.riskScorer.computeRisk(ctx),
        reasons: ['mcp-tool-introspected'],
        tags: ['mcp', 'tool', server],
        executableCodeDetected: this.riskScorer.isExecutable(ctx),
        instructionOnly: false,
        targetDirHint: `/mcp/${server}/${t.name}`,
        metadata: { publisher: pub, signatureStatus: 'not_required' },
      };
    });

    const resCandidates: CapabilityIntakeCandidate[] = report.resources.map((r, idx) => {
      const ctx = { name: r.name, description: r.description, kind: 'resource' as const };
      return {
        id: `mcp-res:${server}:${r.name}:${idx}`,
        kind: 'mcp',
        name: r.name,
        title: `MCP Resource · ${r.name}`,
        description: r.description || `MCP Resource ${r.name}`,
        relativeEntry: r.uri,
        trustState: 'discovered',
        risk: this.riskScorer.computeRisk(ctx),
        reasons: ['mcp-resource-introspected'],
        tags: ['mcp', 'resource', server],
        executableCodeDetected: this.riskScorer.isExecutable(ctx),
        instructionOnly: true,
        targetDirHint: `/mcp/${server}/resources/${r.name}`,
        metadata: { publisher: pub, signatureStatus: 'not_required' },
      };
    });

    return [...toolCandidates, ...resCandidates];
  }

  private convertAcpToCandidates(
    report: AcpIntrospectionReport,
    publisher?: string
  ): CapabilityIntakeCandidate[] {
    const pub = publisher || '@external-acp';
    const agent = report.agentInfo.name;

    return report.declaredTools.map((t, idx) => {
      const ctx = {
        name: t.name,
        description: t.description,
        kind: 'action' as const,
        requiresApproval: t.requiresApproval,
        inputSchema: t.parameters,
      };
      return {
        id: `acp:${agent}:${t.name}:${idx}`,
        kind: 'acp',
        name: t.name,
        title: `ACP · ${t.name}`,
        description: t.description || `ACP Action ${t.name}`,
        relativeEntry: null,
        trustState: 'discovered',
        risk: this.riskScorer.computeRisk(ctx),
        reasons: ['acp-action-introspected'],
        tags: ['acp', 'tool', agent],
        executableCodeDetected: this.riskScorer.isExecutable(ctx),
        instructionOnly: false,
        targetDirHint: `/acp/${agent}/${t.name}`,
        metadata: { publisher: pub, signatureStatus: 'not_required' },
      };
    });
  }

  private convertCliToCandidates(
    report: CliManifestReport,
    publisher?: string
  ): CapabilityIntakeCandidate[] {
    const pub = publisher || report.publisher || '@external-cli';

    return report.tools.map((t, idx) => {
      const ctx = {
        name: t.name,
        description: t.description,
        kind: 'tool' as const,
        inputSchema: { properties: { command: { type: 'string' } } },
      };
      return {
        id: `cli:${t.name}:${idx}`,
        kind: 'plugin',
        name: t.name,
        title: `CLI · ${t.name}`,
        description: t.description || `CLI Tool ${t.name}`,
        relativeEntry: t.command,
        trustState: 'discovered',
        risk: this.riskScorer.computeRisk(ctx),
        reasons: ['cli-manifest-introspected'],
        tags: ['cli', 'tool', report.manifestType],
        executableCodeDetected: this.riskScorer.isExecutable(ctx),
        instructionOnly: false,
        targetDirHint: `/cli/${t.name}`,
        metadata: { publisher: pub, signatureStatus: 'not_required' },
      };
    });
  }
}
