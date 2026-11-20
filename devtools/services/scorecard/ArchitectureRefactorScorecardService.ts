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
  version: string;
  generatedAt: string;
  posture: ArchitecturePosture;
  summary: {
    totalFiles: number;
    totalLines: number;
    totalBytes: number;
    rulesPassed: number;
    rulesFailed: number;
    rulesAttention: number;
    hotspots: number;
  };
  rules: ArchitectureRefactorRule[];
  hotspots: ArchitectureRefactorHotspot[];
  boundaries: PresentationBoundaryPolicySnapshot | null;
};

export class ArchitectureRefactorScorecardService {
  private readonly now: () => Date;
  private readonly workspaceRoot: string;
  private readonly srcRoot: string;
  private readonly lineLimit: number;
  private readonly readSourceFiles: () => SourceMetric[];
  private readonly boundaryService: PresentationBoundaryPolicyService;
  private readonly graphService: ArchitectureDependencyGraphService;

  constructor(deps: ArchitectureRefactorScorecardDeps = {}) {
    this.now = deps.now || (() => new Date());
    this.workspaceRoot = deps.workspaceRoot || config.projectRoot;
    this.srcRoot = deps.srcRoot || path.join(this.workspaceRoot, 'src');
    this.lineLimit = deps.lineLimit || 500;
    this.readSourceFiles = deps.readSourceFiles || this.defaultReadSourceFiles;
    this.boundaryService = deps.buildPresentationBoundarySnapshot
      ? { buildSnapshot: deps.buildPresentationBoundarySnapshot } as PresentationBoundaryPolicyService
      : new PresentationBoundaryPolicyService();
    this.graphService = deps.buildDependencyGraphSnapshot
      ? { buildSnapshot: deps.buildDependencyGraphSnapshot } as ArchitectureDependencyGraphService
      : new ArchitectureDependencyGraphService();
  }

  private defaultReadSourceFiles(): SourceMetric[] {
    const metrics: SourceMetric[] = [];
    function walk(dir: string): void {
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          const absolutePath = path.join(entry.path || dir, entry.name);
          if (entry.isDirectory()) {
            if (!entry.name.startsWith('.') && entry.name !== 'node_modules' && entry.name !== 'dist') {
              walk(absolutePath);
            }
          } else if (entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx'))) {
            const content = fs.readFileSync(absolutePath, 'utf8');
            const lines = content.split('\n').length;
            const bytes = Buffer.byteLength(content, 'utf8');
            const relativePath = path.relative(this.workspaceRoot, absolutePath);
            const topLevel = relativePath.split(path.sep)[0];
            metrics.push({
              absolutePath,
              relativePath,
              bytes,
              lines,
              topLevelDirectory: topLevel,
            });
          }
        }
      } catch {
        // Ignore unreadable directories
      }
    }
    walk(this.srcRoot);
    return metrics;
  }

  public buildSnapshot(): ArchitectureRefactorSnapshot {
    const generatedAt = new Date().toISOString();
    const sourceFiles = this.readSourceFiles();
    const boundarySnapshot = this.boundaryService.buildSnapshot();
    const graphSnapshot = this.graphService.buildSnapshot();

    const totalFiles = sourceFiles.length;
    const totalLines = sourceFiles.reduce((sum, f) => sum + f.lines, 0);
    const totalBytes = sourceFiles.reduce((sum, f) => sum + f.bytes, 0);

    const rules = this.evaluateRules(sourceFiles, boundarySnapshot, graphSnapshot);
    const passed = rules.filter((r) => r.status === 'passed').length;
    const failed = rules.filter((r) => r.status === 'failed').length;
    const attention = rules.filter((r) => r.status === 'attention').length;

    const hotspots = this.detectHotspots(sourceFiles);

    const posture: 'healthy' | 'attention' | 'critical' =
      rules.some((r) => r.status === 'failed') ? 'critical' : rules.some((r) => r.status === 'attention') ? 'attention' : 'healthy';

    return {
      version: 'architecture-refactor-scorecard/1',
      generatedAt: new Date().toISOString(),
      posture,
      summary: {
        totalFiles: sourceFiles.length,
        totalLines,
        totalBytes,
        rulesPassed: rules.filter((r) => r.status === 'passed').length,
        rulesFailed: rules.filter((r) => r.status === 'failed').length,
        rulesAttention: rules.filter((r) => r.status === 'attention').length,
        hotspots: hotspots.length,
      },
      rules,
      hotspots,
      boundaries: boundarySnapshot,
    };
  }

  private evaluateRules(
    sourceFiles: SourceMetric[],
    boundarySnapshot: PresentationBoundaryPolicySnapshot,
    graphSnapshot: ArchitectureDependencyGraphSnapshot,
  ): ArchitectureRefactorRule[] {
    const rules: ArchitectureRefactorRule[] = [];

    // Rule: No circular dependencies
    const circular = graphSnapshot.edges.filter((e) => e.circular).length;
    rules.push({
      id: 'no-circular-deps',
      label: 'No Circular Dependencies',
      status: circular === 0 ? 'passed' : 'failed',
      summary: circular === 0 ? 'No circular dependencies detected' : `${circular} circular dependencies found`,
      target: 'ArchitectureDependencyGraph',
      observed: `${circular} circular edges`,
    });

    // Rule: Boundary compliance
    const violations = boundarySnapshot.violations?.length || 0;
    rules.push({
      id: 'boundary-compliance',
      label: 'Boundary Compliance',
      status: violations === 0 ? 'passed' : violations <= 5 ? 'attention' : 'failed',
      summary: violations === 0 ? 'All boundaries respected' : `${violations} boundary violations`,
      target: 'PresentationBoundaryPolicy',
      observed: `${violations} violations`,
    });

    // Rule: File size limits
    const oversized = sourceFiles.filter((f) => f.lines > 500).length;
    rules.push({
      id: 'file-size-limit',
      label: 'File Size Limit (500 lines)',
      status: oversized === 0 ? 'passed' : oversized <= 10 ? 'attention' : 'failed',
      summary: oversized === 0 ? 'All files under 500 lines' : `${oversized} files exceed 500 lines`,
      target: 'SourceMetric',
      observed: `${oversized} oversized files`,
    });

    // Rule: Directory depth
    const deepDirs = sourceFiles.filter((f) => f.relativePath.split('/').length > 6).length;
    rules.push({
      id: 'directory-depth',
      label: 'Directory Depth (max 6)',
      status: deepDirs === 0 ? 'passed' : deepDirs <= 20 ? 'attention' : 'failed',
      summary: deepDirs === 0 ? 'All directories within depth limit' : `${deepDirs} files in deep directories`,
      target: 'SourceMetric',
      observed: `${deepDirs} deep files`,
    });

    return rules;
  }

  private detectHotspots(sourceFiles: SourceMetric[]): ArchitectureRefactorHotspot[] {
    const hotspots: ArchitectureRefactorHotspot[] = [];
    for (const file of sourceFiles) {
      if (file.lines > 800 || file.bytes > 40000) {
        hotspots.push({
          path: file.relativePath,
          bytes: file.bytes,
          lines: file.lines,
          status: file.lines > 1200 || file.bytes > 80000 ? 'critical' : 'watch',
        });
      }
    }
    return hotspots.sort((a, b) => b.lines - a.lines).slice(0, 20);
  }
}