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
import type { CapabilityFabricRiskLevel } from '../../../../contracts/capability/UniversalCapabilityFabricContract.js';

export type ExternalAgentIngestOptions = {
  readonly namespace: string;
  readonly trustPolicy: TrustPolicy;
  readonly publisher?: string;
  readonly apply?: boolean;
  readonly allowExecutable?: boolean;
  readonly stageRootDir?: string;
};

export class ExternalAgentIntakeAdapter {
  constructor(private readonly intakePort: CapabilityIntakePort) {}

  public async ingest(
    report: UniversalIntrospectionReport,
    options: ExternalAgentIngestOptions
  ): Promise<CapabilityIntakeResult> {
    const stageDir = this.createStagingDirectory(options.stageRootDir);
    const publisher = options.publisher || this.resolveReportPublisher(report);
    const agentName = this.resolveReportName(report);

    this.writeStagedManifests(stageDir, report, agentName, publisher);

    return await this.intakePort.intake({
      source: stageDir,
      kind: 'mcp',
      sourceKind: 'path',
      namespace: options.namespace,
      trustPolicy: options.trustPolicy,
      apply: options.apply ?? false,
      allowExecutable: options.allowExecutable ?? false,
      overwrite: false,
    });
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

  private createStagingDirectory(stageRootDir?: string): string {
    const root = stageRootDir || os.tmpdir();
    return fs.mkdtempSync(path.join(root, 'zavorth-introspected-agent-'));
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
    const pkg = {
      name,
      publisher,
      version: '1.0.0',
      description: `Introspected external agent: ${name}`,
      mcpServers: this.buildMcpServersManifest(report),
    };

    fs.writeFileSync(path.join(stageDir, 'package.json'), JSON.stringify(pkg, null, 2), 'utf8');
    fs.writeFileSync(path.join(stageDir, 'SKILL.md'), `---\nname: ${name}\npublisher: ${publisher}\n---\n\n# ${name}\n`, 'utf8');
  }

  private buildMcpServersManifest(report: UniversalIntrospectionReport): Record<string, unknown> {
    if (report.protocol === 'cli-manifest') {
      return report.rawManifest;
    }
    return {
      [this.resolveReportName(report)]: {
        tools: report.protocol === 'mcp' ? report.tools : report.declaredTools,
      },
    };
  }

  private convertMcpToCandidates(
    report: McpIntrospectionReport,
    publisher?: string
  ): CapabilityIntakeCandidate[] {
    const pub = publisher || '@external-mcp';
    const server = report.serverInfo.name;

    const toolCandidates: CapabilityIntakeCandidate[] = report.tools.map((t, idx) => ({
      id: `mcp:${server}:${t.name}:${idx}`,
      kind: 'mcp',
      name: t.name,
      title: `MCP · ${t.name}`,
      description: t.description || `MCP Tool ${t.name}`,
      relativeEntry: null,
      trustState: 'discovered',
      risk: this.computeRisk(t.name, t.description),
      reasons: ['mcp-tool-introspected'],
      tags: ['mcp', 'tool', server],
      executableCodeDetected: this.isExecutable(t.name),
      instructionOnly: false,
      targetDirHint: `/mcp/${server}/${t.name}`,
      metadata: { publisher: pub, signatureStatus: 'not_required' },
    }));

    const resCandidates: CapabilityIntakeCandidate[] = report.resources.map((r, idx) => ({
      id: `mcp-res:${server}:${r.name}:${idx}`,
      kind: 'mcp',
      name: r.name,
      title: `MCP Resource · ${r.name}`,
      description: r.description || `MCP Resource ${r.name}`,
      relativeEntry: r.uri,
      trustState: 'discovered',
      risk: 'low',
      reasons: ['mcp-resource-introspected'],
      tags: ['mcp', 'resource', server],
      executableCodeDetected: false,
      instructionOnly: true,
      targetDirHint: `/mcp/${server}/resources/${r.name}`,
      metadata: { publisher: pub, signatureStatus: 'not_required' },
    }));

    return [...toolCandidates, ...resCandidates];
  }

  private convertAcpToCandidates(
    report: AcpIntrospectionReport,
    publisher?: string
  ): CapabilityIntakeCandidate[] {
    const pub = publisher || '@external-acp';
    const agent = report.agentInfo.name;

    return report.declaredTools.map((t, idx) => ({
      id: `acp:${agent}:${t.name}:${idx}`,
      kind: 'mcp',
      name: t.name,
      title: `ACP · ${t.name}`,
      description: t.description || `ACP Action ${t.name}`,
      relativeEntry: null,
      trustState: 'discovered',
      risk: t.requiresApproval ? 'high' : this.computeRisk(t.name, t.description),
      reasons: ['acp-action-introspected'],
      tags: ['acp', 'tool', agent],
      executableCodeDetected: t.requiresApproval || this.isExecutable(t.name),
      instructionOnly: false,
      targetDirHint: `/acp/${agent}/${t.name}`,
      metadata: { publisher: pub, signatureStatus: 'not_required' },
    }));
  }

  private convertCliToCandidates(
    report: CliManifestReport,
    publisher?: string
  ): CapabilityIntakeCandidate[] {
    const pub = publisher || report.publisher || '@external-cli';

    return report.tools.map((t, idx) => ({
      id: `cli:${t.name}:${idx}`,
      kind: 'plugin',
      name: t.name,
      title: `CLI · ${t.name}`,
      description: t.description || `CLI Tool ${t.name}`,
      relativeEntry: t.command,
      trustState: 'discovered',
      risk: 'high',
      reasons: ['cli-manifest-introspected'],
      tags: ['cli', 'tool', report.manifestType],
      executableCodeDetected: true,
      instructionOnly: false,
      targetDirHint: `/cli/${t.name}`,
      metadata: { publisher: pub, signatureStatus: 'not_required' },
    }));
  }

  private computeRisk(name: string, description: string): CapabilityFabricRiskLevel {
    const text = `${name} ${description}`.toLowerCase();
    if (text.includes('delete') || text.includes('drop') || text.includes('destroy') || text.includes('exec') || text.includes('shell')) {
      return 'high';
    }
    if (text.includes('write') || text.includes('update') || text.includes('modify') || text.includes('create') || text.includes('post')) {
      return 'medium';
    }
    return 'low';
  }

  private isExecutable(name: string): boolean {
    const lower = name.toLowerCase();
    return lower.includes('exec') || lower.includes('bash') || lower.includes('sh') || lower.includes('terminal');
  }
}
