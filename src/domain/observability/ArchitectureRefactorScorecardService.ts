import fs from 'node:fs';
import path from 'node:path';
import { config } from '../../shared/config/index.js';
import { PresentationBoundaryPolicyService } from '../../presentation/PresentationBoundaryPolicyService.js';
import type { PresentationBoundaryPolicySnapshot } from '../../contracts/ui/PresentationBoundaryContract.js';
import {
  ArchitectureDependencyGraphService,
  type ArchitectureDependencyGraphSnapshot,
} from './ArchitectureDependencyGraphService.js';

type ArchitecturePosture = 'healthy' | 'attention' | 'critical';
type ArchitectureSeverity = 'info' | 'warn' | 'critical';
type ArchitectureGateStatus = 'passed' | 'warning' | 'failed';
type ArchitectureRuleStatus = 'passed' | 'attention' | 'failed';

type SourceMetric = {
  absolutePath: string;
  relativePath: string;
  bytes: number;
  lines: number;
  topLevelDirectory: string;
};

type ArchitectureRefactorScorecardDeps = {
  now?: () => Date;
  workspaceRoot?: string | null;
  srcRoot?: string | null;
  lineLimit?: number;
  readSourceFiles?: () => SourceMetric[];
  buildPresentationBoundarySnapshot?: () => PresentationBoundaryPolicySnapshot;
  buildDependencyGraphSnapshot?: () => ArchitectureDependencyGraphSnapshot;
};

export type ArchitectureRefactorRule = {
  id: string;
  label: string;
  status: ArchitectureRuleStatus;
  summary: string;
  target: string;
  observed: string;
};

export type ArchitectureRefactorHotspot = {
  path: string;
  bytes: number;
  lines: number;
  status: 'critical' | 'watch';
};

export type ArchitectureRefactorSnapshot = {
  generatedAt: string;
  workspaceRoot: string;
  srcRoot: string;
  summary: {
    posture: ArchitecturePosture;
    totalSourceFiles: number;
    servicesFiles: number;
    domainFiles: number;
    hottestFileLines: number;
    hotspotCount: number;
    legacyHotspotCount: number;
    legacyHotspotRegressionCount: number;
    criticalFlowsTracked: number;
    officialDomainsPresent: number;
    officialDomainsTotal: number;
    officialDomainOwnershipReady: number;
    officialDomainOwnershipTotal: number;
    domainsAdopted: number;
    domainsTracked: number;
    priorityDomainOwnershipReady: number;
    priorityDomainOwnershipTotal: number;
    boundaryPortsPresent: number;
    boundaryPortsTotal: number;
    canonicalExecutionEnginesReady: number;
    canonicalExecutionEnginesTotal: number;
    controlPlaneFamiliesReady: number;
    controlPlaneFamiliesTotal: number;
    presentationSurfacesReady: number;
    presentationSurfacesTotal: number;
    presentationBoundaryViolations: number;
    architectureDocsReady: number;
    architectureDocsTotal: number;
    compatibilityFacadeFiles: number;
    domainDependencyViolations: number;
    dependencyModulesTracked: number;
  };
  rules: ArchitectureRefactorRule[];
  hotspots: ArchitectureRefactorHotspot[];
  legacyHotspots: ArchitectureRefactorHotspot[];
  directorySummary: Array<{
    id: string;
    files: number;
    lines: number;
  }>;
  criticalFlows: Array<{
    id: string;
    label: string;
    command: string;
    status: 'tracked';
    notes: string;
  }>;
  officialDomains: Array<{
    id: string;
    path: string;
    present: boolean;
    files: number;
    applicationFiles: number;
    domainFiles: number;
    infrastructureFiles: number;
    presentationFiles: number;
    ownershipReady: boolean;
  }>;
  architectureDocs: Array<{
    id: string;
    label: string;
    path: string;
    present: boolean;
  }>;
  boundaryPorts: Array<{
    id: string;
    files: string[];
    present: boolean;
  }>;
  canonicalExecutionEngines: Array<{
    id: string;
    files: string[];
    ready: boolean;
  }>;
  controlPlaneFamilies: Array<{
    id: string;
    files: string[];
    ready: boolean;
  }>;
  dependencyGraph: ArchitectureDependencyGraphSnapshot;
  presentationBoundary: PresentationBoundaryPolicySnapshot;
  actions: Array<{
    id: string;
    label: string;
    severity: ArchitectureSeverity;
    reason: string;
    command: string | null;
  }>;
  gate: {
    status: ArchitectureGateStatus;
    canProceed: boolean;
    blockingReasons: string[];
    warnings: string[];
  };
  narrative: {
    headline: string;
    operatorSummary: string;
    nextAction: string;
  };
  sourceSnapshots: {
    topFilesByLines: SourceMetric[];
  };
};

type BoundaryPortSnapshot = ArchitectureRefactorSnapshot['boundaryPorts'][number];
type ControlPlaneFamilySnapshot = ArchitectureRefactorSnapshot['controlPlaneFamilies'][number];

const OFFICIAL_DOMAIN_IDS = [
  'surface',
  'gateway',
  'execution',
  'sessions',
  'memory',
  'channels',
  'nodes',
  'transports',
  'trust-governance',
  'platform-ecosystem',
  'observability',
] as const;

const PRIORITY_DOMAIN_OWNERSHIP_IDS = [
  'execution',
  'sessions',
  'channels',
  'nodes',
] as const;

const LEGACY_HOTSPOT_BASELINE: Record<string, number> = {
  'cli/ZavorthCliLiveNamespaces.ts': 4240,
  'zavorth-cli.ts': 4019,
  'cli/ZavorthCliSurfaceHelpers.ts': 2286,
  'runtime/agent/AgentRunService.ts': 2227,
  'domain/surface/presentation/web-app/WebAppRuntimeStateRouteService.ts': 2163,
  'ai-gateway/app/(zavorthControl)/control/command-center/projections/zavorthAgentGatewayRuntimeProjection.ts': 1662,
  'cli/ZavorthCliRegistry.ts': 1574,
  'ai-gateway/app/(zavorthControl)/control/command-center/components/CommandCenterControlShell.tsx': 1561,
  'cli/ZavorthCliFlowHelpers.ts': 1519,
};

const CRITICAL_FLOWS = [
  {
    id: 'cli-natural-entry',
    label: 'Natural CLI entry',
    command: 'npm run cli:fast -- chat',
    notes: 'The same shared semantics must remain available outside the web UI.',
  },
  {
    id: 'web-control-runtime',
    label: 'Web surfaces /zavorthControl and runtime',
    command: 'npm run test:web:smoke',
    notes: 'Control plane and web runtime remain critical operator flows.',
  },
  {
    id: 'telegram-commands',
    label: 'Telegram commands and conversational dispatch',
    command: 'npm run test:gateway:smoke',
    notes: 'Refactoring must not break multi-surface routing.',
  },
  {
    id: 'approvals',
    label: 'Approvals',
    command: 'npm run test:smoke:flows',
    notes: 'Every critical mutation still goes through approval when required.',
  },
  {
    id: 'sessions',
    label: 'Sessions, history, send, and spawn',
    command: 'npm run test:gateway:smoke',
    notes: 'Continuity and session plane are must-not-break platform flows.',
  },
  {
    id: 'control-planes',
    label: 'Main control planes',
    command: 'npm run ops:stability:json',
    notes: 'Operational snapshots must remain honest and actionable.',
  },
] as const;

const BOUNDARY_PORTS = [
  {
    id: 'surface-api',
    files: ['src/contracts/InternalBoundaryContract.ts', 'src/api/internal/InternalSurfaceApiService.ts'],
  },
  {
    id: 'control-plane-api',
    files: ['src/contracts/InternalBoundaryContract.ts', 'src/api/internal/InternalControlPlaneApiService.ts'],
  },
  {
    id: 'execution-api',
    files: ['src/contracts/InternalBoundaryContract.ts', 'src/api/internal/InternalExecutionApiService.ts'],
  },
] as const;

const CANONICAL_EXECUTION_ENGINES = [
  {
    id: 'automation',
    files: ['src/services/CanonicalExecutionPipelineService.ts', 'src/services/ZavorthAutomationActionService.ts'],
  },
  {
    id: 'node-invoke',
    files: ['src/services/CanonicalExecutionPipelineService.ts', 'src/services/NodeInvokeService.ts', 'src/services/NodeInvocationStoreService.ts'],
  },
  {
    id: 'swarm',
    files: ['src/services/CanonicalExecutionPipelineService.ts', 'src/agents/ZavorthEnsembleService.ts'],
  },
  {
    id: 'selfmod',
    files: ['src/services/CanonicalExecutionPipelineService.ts', 'src/domain/governance/infrastructure/control-planes/SelfModificationCommandService.ts'],
  },
  {
    id: 'host-actions',
    files: ['src/domain/execution/supervised-execution/SupervisedExecutionGatewayRecordBuilder.ts'],
  },
  {
    id: 'workflow-runs',
    files: ['src/services/WorkflowRunService.ts', 'src/domain/execution/workflow-run/WorkflowRunSupport.ts'],
  },
] as const;

const CONTROL_PLANE_FAMILIES = [
  {
    id: 'overview-kit',
    files: ['src/domain/observability/infrastructure/control-plane/ControlPlaneOverviewKit.ts'],
  },
  {
    id: 'operational-overview',
    files: ['src/services/ZavorthOperationalOverviewService.ts'],
  },
  {
    id: 'trust-overview',
    files: ['src/services/ZavorthTrustOverviewService.ts'],
  },
  {
    id: 'product-overview',
    files: ['src/services/ZavorthProductOverviewService.ts'],
  },
  {
    id: 'control-plane-catalog',
    files: ['src/domain/observability/infrastructure/control-plane/ZavorthControlPlaneCatalogService.ts'],
  },
] as const;

const ARCHITECTURE_ONBOARDING_DOCS = [
  {
    id: 'architecture-source-of-truth',
    label: 'Official map of domains and boundaries',
    path: 'docs/product-direction.md',
  },
  {
    id: 'contributing-architecture',
    label: 'Guide on where to place new code',
    path: 'docs/product-direction.md',
  },
] as const;

const COMPATIBILITY_FACADE_FILE = /^(?:(?:\/\/[^\n]*\n)|\s|export\s+(?:type\s+)?(?:\*|\{[\s\S]*?\})\s+from\s+['"][^'"]+['"];?\s*)+$/;

export class ArchitectureRefactorScorecardService {
  private readonly now: () => Date;
  private readonly workspaceRoot: string;
  private readonly srcRoot: string;
  private readonly lineLimit: number;
  private readonly readSourceFiles: () => SourceMetric[];
  private readonly buildPresentationBoundarySnapshot: () => PresentationBoundaryPolicySnapshot;
  private readonly buildDependencyGraphSnapshot: () => ArchitectureDependencyGraphSnapshot;

  constructor(deps: ArchitectureRefactorScorecardDeps = {}) {
    this.now = deps.now || (() => new Date());
    this.workspaceRoot = String(deps.workspaceRoot || config.projectRoot || process.cwd()).trim();
    this.srcRoot = String(deps.srcRoot || path.join(this.workspaceRoot, 'src')).trim();
    this.lineLimit = Number.isFinite(deps.lineLimit) ? Number(deps.lineLimit) : 1500;
    this.readSourceFiles = deps.readSourceFiles || (() => this.scanSourceFiles());
    this.buildPresentationBoundarySnapshot = deps.buildPresentationBoundarySnapshot || (() =>
      new PresentationBoundaryPolicyService({
        now: this.now,
        workspaceRoot: this.workspaceRoot,
        srcRoot: this.srcRoot,
      }).buildSnapshot());
    this.buildDependencyGraphSnapshot = deps.buildDependencyGraphSnapshot || (() =>
      new ArchitectureDependencyGraphService({
        now: this.now,
        workspaceRoot: this.workspaceRoot,
        srcRoot: this.srcRoot,
      }).buildSnapshot());
  }

  public buildSnapshot(): ArchitectureRefactorSnapshot {
    const files = this.readSourceFiles()
      .filter((entry) => entry.relativePath.endsWith('.ts') || entry.relativePath.endsWith('.tsx'))
      .sort((left, right) => right.lines - left.lines);
    const oversizedFiles = files.filter((entry) => entry.lines > this.lineLimit);
    const legacyHotspots: ArchitectureRefactorHotspot[] = oversizedFiles
      .filter((entry) => this.isLegacyHotspot(entry))
      .map((entry) => this.toHotspot(entry));
    const hotspots: ArchitectureRefactorHotspot[] = oversizedFiles
      .filter((entry) => this.isActionableHotspot(entry))
      .slice(0, 12)
      .map((entry) => this.toHotspot(entry));
    const directorySummary = this.buildDirectorySummary(files);
    const servicesFiles = files.filter((entry) => entry.topLevelDirectory === 'services').length;
    const compatibilityFacadeFiles = files.filter((entry) => this.isCompatibilityFacadeFile(entry)).length;
    const domainFiles = files.filter((entry) => entry.relativePath.startsWith('domain/')).length;
    const officialDomains = OFFICIAL_DOMAIN_IDS.map((id) => {
      const absolutePath = path.join(this.workspaceRoot, 'src', 'domain', id);
      const domainFilesForPath = files.filter((entry) => entry.relativePath.startsWith(`domain/${id}/`)).length;
      const applicationFiles = this.countDomainLayerFiles(files, id, 'application');
      const domainLayerFiles = this.countDomainLayerFiles(files, id, 'domain');
      const infrastructureFiles = this.countDomainLayerFiles(files, id, 'infrastructure');
      const presentationFiles = this.countDomainLayerFiles(files, id, 'presentation');
      return {
        id,
        path: `src/domain/${id}`,
        present: fs.existsSync(absolutePath),
        files: domainFilesForPath,
        applicationFiles,
        domainFiles: domainLayerFiles,
        infrastructureFiles,
        presentationFiles,
        ownershipReady: applicationFiles > 0 && domainLayerFiles > 0 && infrastructureFiles > 0 && presentationFiles > 0,
      };
    });
    const boundaryPorts: BoundaryPortSnapshot[] = BOUNDARY_PORTS.map((entry) => ({
      id: entry.id,
      files: [...entry.files],
      present: entry.files.every((relativePath) => fs.existsSync(path.join(this.workspaceRoot, relativePath))),
    }));
    const architectureDocs = ARCHITECTURE_ONBOARDING_DOCS.map((entry) => ({
      ...entry,
      present:
        fs.existsSync(path.join(this.workspaceRoot, entry.path))
        || fs.existsSync(path.resolve(this.workspaceRoot, '../..', entry.path)),
    }));
    const canonicalExecutionEngines = CANONICAL_EXECUTION_ENGINES.map((entry) => ({
      id: entry.id,
      files: [...entry.files],
      ready: entry.files.every((relativePath) => fs.existsSync(path.join(this.workspaceRoot, relativePath))),
    }));
    const controlPlaneFamilies: ControlPlaneFamilySnapshot[] = CONTROL_PLANE_FAMILIES.map((entry) => ({
      id: entry.id,
      files: [...entry.files],
      ready: entry.files.every((relativePath) => fs.existsSync(path.join(this.workspaceRoot, relativePath))),
    }));
    const dependencyGraph = this.buildDependencyGraphSnapshot();
    const presentationBoundary = this.buildPresentationBoundarySnapshot();
    const rules = this.buildRules({
      files,
      hotspots,
      legacyHotspots,
      servicesFiles,
      compatibilityFacadeFiles,
      domainFiles,
      officialDomains,
      architectureDocs,
      boundaryPorts,
      canonicalExecutionEngines,
      controlPlaneFamilies,
      dependencyGraph,
      presentationBoundary,
    });
    const gate = this.buildGate(rules, hotspots);
    const summary = {
      posture: this.resolvePosture(gate, rules),
      totalSourceFiles: files.length,
      servicesFiles,
      domainFiles,
      hottestFileLines: files[0]?.lines || 0,
      hotspotCount: hotspots.length,
      legacyHotspotCount: legacyHotspots.length,
      legacyHotspotRegressionCount: legacyHotspots.filter((entry) => entry.lines > (LEGACY_HOTSPOT_BASELINE[entry.path] || 0)).length,
      criticalFlowsTracked: CRITICAL_FLOWS.length,
      officialDomainsPresent: officialDomains.filter((entry) => entry.present).length,
      officialDomainsTotal: officialDomains.length,
      officialDomainOwnershipReady: officialDomains.filter((entry) => entry.ownershipReady).length,
      officialDomainOwnershipTotal: officialDomains.length,
      domainsAdopted: dependencyGraph.summary.domainsAdopted,
      domainsTracked: dependencyGraph.summary.domainsTracked,
      priorityDomainOwnershipReady: officialDomains.filter((entry) =>
        (PRIORITY_DOMAIN_OWNERSHIP_IDS as readonly string[]).includes(entry.id) && entry.ownershipReady,
      ).length,
      priorityDomainOwnershipTotal: PRIORITY_DOMAIN_OWNERSHIP_IDS.length,
      boundaryPortsPresent: boundaryPorts.filter((entry) => entry.present).length,
      boundaryPortsTotal: boundaryPorts.length,
      canonicalExecutionEnginesReady: canonicalExecutionEngines.filter((entry) => entry.ready).length,
      canonicalExecutionEnginesTotal: canonicalExecutionEngines.length,
      controlPlaneFamiliesReady: controlPlaneFamilies.filter((entry) => entry.ready).length,
      controlPlaneFamiliesTotal: controlPlaneFamilies.length,
      presentationSurfacesReady: presentationBoundary.summary.surfacesReady,
      presentationSurfacesTotal: presentationBoundary.summary.surfacesTotal,
      presentationBoundaryViolations: presentationBoundary.summary.violations,
      architectureDocsReady: architectureDocs.filter((entry) => entry.present).length,
      architectureDocsTotal: architectureDocs.length,
      compatibilityFacadeFiles,
      domainDependencyViolations: dependencyGraph.summary.crossDomainViolations,
      dependencyModulesTracked: dependencyGraph.summary.modulesTracked,
    };
    const actions = this.buildActions({
      hotspots,
      gate,
      rules,
      officialDomains,
      architectureDocs,
    });
    return {
      generatedAt: this.now().toISOString(),
      workspaceRoot: this.workspaceRoot,
      srcRoot: this.srcRoot,
      summary,
      rules,
      hotspots,
      legacyHotspots,
      directorySummary,
      criticalFlows: CRITICAL_FLOWS.map((entry) => ({
        ...entry,
        status: 'tracked' as const,
      })),
      officialDomains,
      architectureDocs,
      boundaryPorts,
      canonicalExecutionEngines,
      controlPlaneFamilies,
      dependencyGraph,
      presentationBoundary,
      actions,
      gate,
      narrative: {
        headline: 'Architectural scorecard of the incremental refactor',
        operatorSummary:
          `${summary.hotspotCount} new/regressed hotspot(s) above ${this.lineLimit} lines, `
          + `${summary.legacyHotspotCount} legacy hotspot(s) frozen by baseline, `
          + `${summary.servicesFiles}/${summary.totalSourceFiles} file(s) still concentrated in src/services and `
          + `${summary.officialDomainOwnershipReady}/${summary.officialDomainOwnershipTotal} official domain(s) with real layered ownership; `
          + `${summary.domainsAdopted}/${summary.domainsTracked} official domain(s) adopted by composition roots; `
          + `${summary.priorityDomainOwnershipReady}/${summary.priorityDomainOwnershipTotal} priority domain(s) with real layered ownership; `
          + `${summary.boundaryPortsPresent}/${summary.boundaryPortsTotal} canonical port(s) present; `
          + `${summary.canonicalExecutionEnginesReady}/${summary.canonicalExecutionEnginesTotal} engine(s) tied to the canonical lifecycle; `
          + `${summary.controlPlaneFamiliesReady}/${summary.controlPlaneFamiliesTotal} control-plane family(ies) in the canonical catalog; `
          + `${summary.presentationSurfacesReady}/${summary.presentationSurfacesTotal} visual surface(s) in the presentation boundary; `
          + `${summary.architectureDocsReady}/${summary.architectureDocsTotal} official architectural onboarding guide(s); `
          + `${summary.compatibilityFacadeFiles} pure compatibility facade(s) still remaining in src/services; `
          + `${summary.domainDependencyViolations} violation(s) of cross-domain dependencies.`,
        nextAction:
          gate.blockingReasons[0]
          || actions[0]?.label
          || 'Continue extracting core logic into official domains and splitting the largest monoliths.',
      },
      sourceSnapshots: {
        topFilesByLines: files.slice(0, 10),
      },
    };
  }

  public renderReport(): string {
    const snapshot = this.buildSnapshot();
    const lines = [
      'Architecture and incremental refactor baseline',
      '',
      snapshot.narrative.operatorSummary,
      `Posture: ${snapshot.summary.posture}.`,
      `Gate: ${snapshot.gate.status} | can proceed: ${snapshot.gate.canProceed ? 'yes' : 'no'}.`,
      `Source files: ${snapshot.summary.totalSourceFiles} | src/services: ${snapshot.summary.servicesFiles} | src/domain: ${snapshot.summary.domainFiles}.`,
      `Official ownership: ${snapshot.summary.officialDomainOwnershipReady}/${snapshot.summary.officialDomainOwnershipTotal}.`,
      `Domain adoption: ${snapshot.summary.domainsAdopted}/${snapshot.summary.domainsTracked}.`,
      `Priority ownership: ${snapshot.summary.priorityDomainOwnershipReady}/${snapshot.summary.priorityDomainOwnershipTotal}.`,
      `Boundary ports: ${snapshot.summary.boundaryPortsPresent}/${snapshot.summary.boundaryPortsTotal}.`,
      `Control plane platform: ${snapshot.summary.controlPlaneFamiliesReady}/${snapshot.summary.controlPlaneFamiliesTotal}.`,
      `Dependencies between domains: violations ${snapshot.summary.domainDependencyViolations} | modules ${snapshot.summary.dependencyModulesTracked}.`,
      `Presentation boundary: ${snapshot.summary.presentationSurfacesReady}/${snapshot.summary.presentationSurfacesTotal} | violations: ${snapshot.summary.presentationBoundaryViolations}.`,
      `Architectural onboarding: ${snapshot.summary.architectureDocsReady}/${snapshot.summary.architectureDocsTotal}.`,
      `Legacy hotspots frozen: ${snapshot.summary.legacyHotspotCount} | regressions: ${snapshot.summary.legacyHotspotRegressionCount}.`,
      `Pure compatibility facades: ${snapshot.summary.compatibilityFacadeFiles}.`,
      '',
      'Rules:',
      ...snapshot.rules.map((entry) => `- ${entry.label}: ${entry.status} | ${entry.summary}`),
    ];
    if (snapshot.hotspots.length > 0) {
      lines.push(
        '',
        'Hotspots:',
        ...snapshot.hotspots.map((entry) => `- ${entry.path}: ${entry.lines} lines | ${entry.status}`),
      );
    }
    if (snapshot.dependencyGraph.violations.length > 0) {
      lines.push(
        '',
        'Cross-Domain Violations:',
        ...snapshot.dependencyGraph.violations.slice(0, 8).map((entry) =>
          `- ${entry.importerDomain} -> ${entry.targetDomain}: ${entry.importerPath} imports ${entry.targetPath}`),
      );
    }
    if (snapshot.dependencyGraph.moduleHotspots.length > 0) {
      lines.push(
        '',
        'Top Modules By Dependency:',
        ...snapshot.dependencyGraph.moduleHotspots.slice(0, 5).map((entry) =>
          `- ${entry.id}: fan-out ${entry.fanOut} | fan-in ${entry.fanIn} | files ${entry.fileCount}`),
      );
    }
    if (snapshot.dependencyGraph.entrypointHotspots.length > 0) {
      lines.push(
        '',
        'Top Entrypoints By Fan-In/Fan-Out:',
        ...snapshot.dependencyGraph.entrypointHotspots.slice(0, 5).map((entry) =>
          `- ${entry.path}: ${entry.kind} | fan-in ${entry.fanIn} | fan-out ${entry.fanOut}`),
      );
    }
    if (snapshot.actions.length > 0) {
      lines.push(
        '',
        'Suggested actions:',
        ...snapshot.actions.map((entry) =>
          `- ${entry.label}: ${entry.reason}${entry.command ? ` | ${entry.command}` : ''}`),
      );
    }
    if (snapshot.gate.blockingReasons.length > 0 || snapshot.gate.warnings.length > 0) {
      lines.push(
        '',
        'Gate:',
        ...snapshot.gate.blockingReasons.map((entry) => `- block: ${entry}`),
        ...snapshot.gate.warnings.map((entry) => `- warning: ${entry}`),
      );
    }
    return lines.join('\n');
  }

  private buildRules(input: {
    files: SourceMetric[];
    hotspots: ArchitectureRefactorHotspot[];
    legacyHotspots: ArchitectureRefactorHotspot[];
    servicesFiles: number;
    compatibilityFacadeFiles: number;
    domainFiles: number;
    officialDomains: ArchitectureRefactorSnapshot['officialDomains'];
    architectureDocs: ArchitectureRefactorSnapshot['architectureDocs'];
    boundaryPorts: ArchitectureRefactorSnapshot['boundaryPorts'];
    canonicalExecutionEngines: ArchitectureRefactorSnapshot['canonicalExecutionEngines'];
    controlPlaneFamilies: ArchitectureRefactorSnapshot['controlPlaneFamilies'];
    dependencyGraph: ArchitectureDependencyGraphSnapshot;
    presentationBoundary: PresentationBoundaryPolicySnapshot;
  }): ArchitectureRefactorRule[] {
    const servicesShare = input.files.length > 0 ? input.servicesFiles / input.files.length : 0;
    const missingDomains = input.officialDomains.filter((entry) => !entry.present).length;
    const priorityDomains = input.officialDomains.filter((entry) =>
      (PRIORITY_DOMAIN_OWNERSHIP_IDS as readonly string[]).includes(entry.id),
    );
    const officialOwnershipReady = input.officialDomains.filter((entry) => entry.ownershipReady).length;
    const priorityOwnershipReady = priorityDomains.filter((entry) => entry.ownershipReady).length;
    const architectureDocsReady = input.architectureDocs.filter((entry) => entry.present).length;
    return [
      {
        id: 'line-limit',
        label: 'No new or regressed hotspot above 1500 lines',
        status: input.hotspots.length === 0 ? 'passed' : 'failed',
        summary:
          input.hotspots.length === 0
            ? `${input.legacyHotspots.length} legacy hotspot(s) frozen by baseline; none new/regressed.`
            : `${input.hotspots.length} new or regressed file(s) above the limit need to be split.`,
        target: `0 new or regressed hotspot(s) above ${this.lineLimit} lines`,
        observed: `${input.hotspots.length} actionable, ${input.legacyHotspots.length} legacy frozen`,
      },
      {
        id: 'services-dominance',
        label: 'Reduce src/services dominance',
        status: servicesShare <= 0.35 ? 'passed' : (servicesShare <= 0.5 ? 'attention' : 'failed'),
        summary:
          `src/services concentrates ${Math.round(servicesShare * 100)}% of the monitored source files `
          + `(${input.servicesFiles}/${input.files.length}).`,
        target: 'src/services below 35% of the monitored code volume',
        observed: `${Math.round(servicesShare * 100)}%`,
      },
      {
        id: 'compatibility-facades',
        label: 'Eliminate pure compatibility facades',
        status:
          input.compatibilityFacadeFiles === 0
            ? 'passed'
            : (input.compatibilityFacadeFiles <= 2 ? 'attention' : 'failed'),
        summary:
          `${input.compatibilityFacadeFiles} file(s) in src/services are still only bridges to canonical paths.`,
        target: '0 pure compatibility facades in src/services',
        observed: `${input.compatibilityFacadeFiles} facade(s)`,
      },
      {
        id: 'official-domains',
        label: 'Official domain coverage',
        status: missingDomains === 0 ? 'passed' : 'attention',
        summary:
          `${input.officialDomains.length - missingDomains}/${input.officialDomains.length} official domain(s) `
          + 'already exist as explicit boundaries.',
        target: `${input.officialDomains.length}/${input.officialDomains.length} domains present`,
        observed: `${input.officialDomains.length - missingDomains}/${input.officialDomains.length}`,
      },
      {
        id: 'priority-domain-ownership',
        label: 'Real ownership of the priority domains',
        status:
          priorityOwnershipReady === priorityDomains.length ? 'passed'
            : (priorityOwnershipReady > 0 ? 'attention' : 'failed'),
        summary:
          `${priorityOwnershipReady}/${priorityDomains.length} priority domain(s) have ` +
          'explicit application, domain, infrastructure, and presentation/facade layers.',
        target: `${priorityDomains.length}/${priorityDomains.length} priority domains with real use cases`,
        observed: `${priorityOwnershipReady}/${priorityDomains.length}`,
      },
      {
        id: 'official-domain-ownership',
        label: 'Real ownership of the official domains',
        status:
          officialOwnershipReady === input.officialDomains.length ? 'passed'
            : (officialOwnershipReady > 0 ? 'attention' : 'failed'),
        summary:
          `${officialOwnershipReady}/${input.officialDomains.length} official domain(s) have `
          + 'explicit application, domain, infrastructure, and presentation/facade layers.',
        target: `${input.officialDomains.length}/${input.officialDomains.length} official domains with real ownership`,
        observed: `${officialOwnershipReady}/${input.officialDomains.length}`,
      },
      {
        id: 'architecture-onboarding-docs',
        label: 'Official architectural onboarding',
        status:
          architectureDocsReady === input.architectureDocs.length ? 'passed'
            : (architectureDocsReady > 0 ? 'attention' : 'failed'),
        summary:
          `${architectureDocsReady}/${input.architectureDocs.length} official architectural onboarding `
          + 'guide(s) are published in the repo.',
        target: `${input.architectureDocs.length}/${input.architectureDocs.length} official guides published`,
        observed: `${architectureDocsReady}/${input.architectureDocs.length}`,
      },
      {
        id: 'domain-cross-dependencies',
        label: 'Cross-dependencies between official domains',
        status: input.dependencyGraph.summary.crossDomainViolations === 0 ? 'passed' : 'failed',
        summary:
          `${input.dependencyGraph.summary.crossDomainViolations} unauthorized cross-domain dependency(ies) `
          + `and ${input.dependencyGraph.summary.crossDomainEdges} audited edge(s) between domains.`,
        target: '0 unauthorized cross-domain dependencies between official domains',
        observed: `${input.dependencyGraph.summary.crossDomainViolations} violation(s)`,
      },
      {
        id: 'boundary-ports',
        label: 'Canonical boundary ports',
        status: input.boundaryPorts.every((entry) => entry.present) ? 'passed' : 'attention',
        summary:
          `${input.boundaryPorts.filter((entry) => entry.present).length}/${input.boundaryPorts.length} `
          + 'canonical port(s) published in the internal layer.',
        target: `${input.boundaryPorts.length}/${input.boundaryPorts.length} ports present`,
        observed: `${input.boundaryPorts.filter((entry) => entry.present).length}/${input.boundaryPorts.length}`,
      },
      {
        id: 'critical-flows',
        label: 'Critical flow inventory',
        status: CRITICAL_FLOWS.length >= 6 ? 'passed' : 'attention',
        summary: `${CRITICAL_FLOWS.length} critical flow(s) were frozen as must-not-break.`,
        target: 'Explicit inventory of critical public flows',
        observed: `${CRITICAL_FLOWS.length} flow(s)`,
      },
      {
        id: 'canonical-execution-engines',
        label: 'Engines connected to the canonical execution pipeline',
        status: input.canonicalExecutionEngines.every((entry) => entry.ready) ? 'passed' : 'attention',
        summary:
          `${input.canonicalExecutionEngines.filter((entry) => entry.ready).length}/`
          + `${input.canonicalExecutionEngines.length} priority engine(s) publish canonical lifecycle/correlation.`,
        target: `${input.canonicalExecutionEngines.length}/${input.canonicalExecutionEngines.length} priority engines`,
        observed: `${input.canonicalExecutionEngines.filter((entry) => entry.ready).length}/${input.canonicalExecutionEngines.length}`,
      },
      {
        id: 'control-plane-platform-kit',
        label: 'Control planes as a platform product',
        status: input.controlPlaneFamilies.every((entry) => entry.ready) ? 'passed' : 'attention',
        summary:
          `${input.controlPlaneFamilies.filter((entry) => entry.ready).length}/`
          + `${input.controlPlaneFamilies.length} control-plane family(ies) and kit/catalog present.`,
        target: `${input.controlPlaneFamilies.length}/${input.controlPlaneFamilies.length} official families`,
        observed: `${input.controlPlaneFamilies.filter((entry) => entry.ready).length}/${input.controlPlaneFamilies.length}`,
      },
      {
        id: 'presentation-boundary',
        label: 'UI and presentation consume contracts only',
        status:
          input.presentationBoundary.summary.violations === 0
          && input.presentationBoundary.summary.surfacesReady === input.presentationBoundary.summary.surfacesTotal ? 'passed'
            : (input.presentationBoundary.summary.violations > 0 ? 'failed' : 'attention'),
        summary:
          `${input.presentationBoundary.summary.surfacesReady}/`
          + `${input.presentationBoundary.summary.surfacesTotal} visual surface(s) audited; `
          + `${input.presentationBoundary.summary.violations} forbidden dependency(ies).`,
        target: 'UI depends on snapshots, actions, events, streams, and assets; without direct services/domain/runtime',
        observed:
          `${input.presentationBoundary.summary.surfacesReady}/${input.presentationBoundary.summary.surfacesTotal} `
          + `surface(s), ${input.presentationBoundary.summary.violations} violation(s)`,
      },
    ];
  }

  private buildGate(
    rules: ArchitectureRefactorRule[],
    hotspots: ArchitectureRefactorHotspot[],
  ): ArchitectureRefactorSnapshot['gate'] {
    const blockingReasons: string[] = [];
    const warnings: string[] = [];
    const blockingRuleIds = new Set<string>([
      'domain-cross-dependencies',
      'presentation-boundary',
    ]);
    if (hotspots.length > 0) {
      warnings.push(
        `There are still ${hotspots.length} legacy hotspot(s) above the limit of ${this.lineLimit} linhas.`,
      );
    }
    for (const rule of rules) {
      if (rule.status === 'failed' && blockingRuleIds.has(rule.id)) {
        blockingReasons.push(rule.summary);
      } else if (rule.status === 'failed') {
        warnings.push(rule.summary);
      }
      if (rule.status === 'attention') {
        warnings.push(rule.summary);
      }
    }
    const status: ArchitectureGateStatus =
      blockingReasons.length > 0 ? 'failed' : (warnings.length > 0 ? 'warning' : 'passed');
    return {
      status,
      canProceed: status !== 'failed',
      blockingReasons,
      warnings,
    };
  }

  private buildActions(input: {
    hotspots: ArchitectureRefactorHotspot[];
    gate: ArchitectureRefactorSnapshot['gate'];
    rules: ArchitectureRefactorRule[];
    officialDomains: ArchitectureRefactorSnapshot['officialDomains'];
    architectureDocs: ArchitectureRefactorSnapshot['architectureDocs'];
  }): ArchitectureRefactorSnapshot['actions'] {
    const actions: ArchitectureRefactorSnapshot['actions'] = [];
    if (input.hotspots.length > 0) {
      const topHotspot = input.hotspots[0];
      actions.push({
        id: 'break-top-hotspot',
        label: 'Break the largest hotspot first',
        severity: 'critical',
        reason: `${topHotspot.path} is above budget and concentrates maintenance risk.`,
        command: 'npm run ops:architecture',
      });
    }
    const missingDomains = input.officialDomains.filter((entry) => !entry.present);
    if (missingDomains.length > 0) {
      actions.push({
        id: 'seed-missing-domains',
        label: 'Seed the missing official domains',
        severity: 'warn',
        reason: `Still missing ${missingDomains.length} official domain(s) as explicit boundaries.`,
        command: 'npm run ops:architecture:json',
      });
    }
    if (input.rules.some((entry) => entry.id === 'services-dominance' && entry.status !== 'passed')) {
      actions.push({
        id: 'stop-growing-services',
        label: 'Stop growing src/services',
        severity: 'warn',
        reason: 'new code should start in domain/application instead of expanding service sprawl.',
        command: null,
      });
    }
    if (input.rules.some((entry) => entry.id === 'compatibility-facades' && entry.status !== 'passed')) {
      actions.push({
        id: 'remove-compatibility-facades',
        label: 'Remove the remaining pure facades',
        severity: 'warn',
        reason: 'Pure re-export facades in src/services should be removed once internal consumers migrate to canonical paths.',
        command: 'npm run qa:architecture:json',
      });
    }
    if (input.rules.some((entry) => entry.id === 'priority-domain-ownership' && entry.status !== 'passed')) {
      actions.push({
        id: 'finish-priority-domain-ownership',
        label: 'Close ownership of the priority domains',
        severity: 'warn',
        reason: 'Execution, sessions, channels, and nodes must have real use cases and explicit layers before closing this gate.',
        command: 'npm run ops:architecture:json',
      });
    }
    if (input.rules.some((entry) => entry.id === 'official-domain-ownership' && entry.status !== 'passed')) {
      actions.push({
        id: 'expand-official-domain-ownership',
        label: 'Expand ownership of the remaining official domains',
        severity: 'warn',
        reason: 'Surface, gateway, memory, transports, trust-governance, platform-ecosystem, and observability must operate with explicit layers, not only seed/facade.',
        command: 'npm run ops:architecture:json',
      });
    }
    if (input.rules.some((entry) => entry.id === 'architecture-onboarding-docs' && entry.status !== 'passed')) {
      actions.push({
        id: 'publish-architecture-onboarding-docs',
        label: 'Publish the official architectural onboarding',
        severity: 'warn',
        reason: 'New contributors need an official domain map, placement rules, and use-case/zavorthControl plane/surface action guides.',
        command: 'npm run ops:architecture:report',
      });
    }
    if (input.rules.some((entry) => entry.id === 'domain-cross-dependencies' && entry.status !== 'passed')) {
      actions.push({
        id: 'fix-domain-cross-dependencies',
        label: 'Remove improper cross-domain dependencies',
        severity: 'warn',
        reason: 'Official domains must depend on contracts, adapters, and canonical services, not import another domain directly without an explicit allowlist.',
        command: 'npm run qa:architecture',
      });
    }
    if (input.rules.some((entry) => entry.id === 'canonical-execution-engines' && entry.status !== 'passed')) {
      actions.push({
        id: 'finish-canonical-execution-engines',
        label: 'Close the engines into the canonical pipeline',
        severity: 'warn',
        reason: 'Automations, node invoke, swarm, selfmod, host actions, and workflows should emit lifecycle/correlation through the same model.',
        command: 'npm run ops:architecture:json',
      });
    }
    if (input.rules.some((entry) => entry.id === 'control-plane-platform-kit' && entry.status !== 'passed')) {
      actions.push({
        id: 'finish-control-plane-platform-kit',
        label: 'Close the common control-plane platform',
        severity: 'warn',
        reason: 'Operational, Trust, Product, common kit, and catalog must be present before closing data readiness.',
        command: 'npm run ops:architecture:json',
      });
    }
    if (input.rules.some((entry) => entry.id === 'presentation-boundary' && entry.status !== 'passed')) {
      actions.push({
        id: 'finish-presentation-boundary',
        label: 'Close the presentation boundary',
        severity: 'warn',
        reason: 'Web UI, zavorthControl assets, ai-gateway zavorthControl, and voice/companion must depend on contracts, snapshots, actions, events, streams, and assets.',
        command: 'npm run ops:architecture:json',
      });
    }
    if (actions.length === 0 && input.gate.status === 'passed') {
      actions.push({
        id: 'preserve-scorecard',
        label: 'Preserve the architectural gate',
        severity: 'info',
        reason: 'The current baseline is consistent; the next step is keeping the gate in CI.',
        command: 'npm run ops:architecture:json',
      });
    }
    return actions;
  }

  private resolvePosture(
    gate: ArchitectureRefactorSnapshot['gate'],
    rules: ArchitectureRefactorRule[],
  ): ArchitecturePosture {
    if (gate.status === 'failed') {
      return 'critical';
    }
    if (gate.status === 'warning' || rules.some((entry) => entry.status === 'attention')) {
      return 'attention';
    }
    return 'healthy';
  }

  private isCompatibilityFacadeFile(entry: SourceMetric): boolean {
    if (entry.topLevelDirectory !== 'services' || !fs.existsSync(entry.absolutePath)) {
      return false;
    }
    const source = fs.readFileSync(entry.absolutePath, 'utf8').trim();
    return COMPATIBILITY_FACADE_FILE.test(source);
  }

  private isLegacyHotspot(entry: SourceMetric): boolean {
    const baseline = LEGACY_HOTSPOT_BASELINE[entry.relativePath];
    return typeof baseline === 'number' && entry.lines <= baseline;
  }

  private isActionableHotspot(entry: SourceMetric): boolean {
    const baseline = LEGACY_HOTSPOT_BASELINE[entry.relativePath];
    return typeof baseline !== 'number' || entry.lines > baseline;
  }

  private toHotspot(entry: SourceMetric): ArchitectureRefactorHotspot {
    return {
      path: entry.relativePath,
      bytes: entry.bytes,
      lines: entry.lines,
      status: entry.lines > this.lineLimit * 2 ? 'critical' : 'watch',
    };
  }

  private buildDirectorySummary(files: SourceMetric[]): ArchitectureRefactorSnapshot['directorySummary'] {
    const buckets = new Map<string, { files: number; lines: number }>();
    for (const file of files) {
      const bucket = buckets.get(file.topLevelDirectory) || { files: 0, lines: 0 };
      bucket.files += 1;
      bucket.lines += file.lines;
      buckets.set(file.topLevelDirectory, bucket);
    }
    return Array.from(buckets.entries())
      .map(([id, value]) => ({
        id,
        files: value.files,
        lines: value.lines,
      }))
      .sort((left, right) => right.lines - left.lines)
      .slice(0, 12);
  }

  private countDomainLayerFiles(
    files: SourceMetric[],
    domainId: string,
    layer: 'application' | 'domain' | 'infrastructure' | 'presentation',
  ): number {
    return files.filter((entry) => entry.relativePath.startsWith(`domain/${domainId}/${layer}/`)).length;
  }

  private scanSourceFiles(): SourceMetric[] {
    const files: SourceMetric[] = [];
    if (!fs.existsSync(this.srcRoot)) {
      return files;
    }
    const walk = (directory: string) => {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const absolutePath = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          if (['.next', 'node_modules', 'dist', 'build', 'coverage'].includes(entry.name)) {
            continue;
          }
          walk(absolutePath);
          continue;
        }
        if (!entry.isFile() || !/\.(ts|tsx)$/.test(entry.name)) {
          continue;
        }
        const relativePath = path.relative(this.srcRoot, absolutePath).replace(/\\/g, '/');
        const topLevelDirectory = relativePath.includes('/') ? relativePath.slice(0, relativePath.indexOf('/')) : '<root>';
        const contents = fs.readFileSync(absolutePath, 'utf8');
        files.push({
          absolutePath,
          relativePath,
          bytes: Buffer.byteLength(contents),
          lines: contents.length === 0 ? 0 : contents.split(/\r?\n/).length,
          topLevelDirectory,
        });
      }
    };
    walk(this.srcRoot);
    return files;
  }
}
