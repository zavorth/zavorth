import * as path from 'node:path';
import { SkillCatalogService } from './SkillCatalogService.js';
import {
  ZavorthSkillLearningEngine,
  type SynthesizedSkillPackage,
  type TrajectoryTurn,
} from './ZavorthSkillLearningEngine.js';
import { logger } from '../logger.js';

export interface SkillSynthesisCandidate {
  readonly taskId: string;
  readonly trajectory: TrajectoryTurn[];
  readonly succeeded: boolean;
  readonly domainContext?: string;
}

export interface SkillSynthesisOutcome {
  readonly synthesized: boolean;
  readonly skillName: string | null;
  readonly exportDir: string | null;
  readonly reason: string;
}

export interface ProceduralSkillSynthesizerOptions {
  readonly engine?: ZavorthSkillLearningEngine;
  readonly catalog?: Pick<SkillCatalogService, 'listEntries'>;
  readonly skillLibraryRoot?: string;
  readonly minDistinctTools?: number;
  readonly cooldownMs?: number;
  readonly now?: () => number;
}

const DEFAULT_MIN_DISTINCT_TOOLS = 3;
const DEFAULT_COOLDOWN_MS = 24 * 60 * 60 * 1000;

/**
 * ProceduralSkillSynthesizer — Hermes-strategy promotion bridge.
 *
 * Zavorth already learns per-turn drafts (ExperienceSkillLearningLoopService)
 * and already compiles trajectories into standard SKILL.md packages
 * (ZavorthSkillLearningEngine). This class is the missing link between them:
 * it gates successful multi-tool trajectories (success, tool diversity,
 * catalog dedupe, per-fingerprint cooldown) and compiles the survivors into
 * reviewable packages under skill-library/_synthesized. It never writes to
 * production skill dirs and never duplicates the turn loop.
 */
export class ProceduralSkillSynthesizer {
  private readonly engine: ZavorthSkillLearningEngine;
  private readonly catalog: Pick<SkillCatalogService, 'listEntries'>;
  private readonly skillLibraryRoot: string;
  private readonly minDistinctTools: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;
  private readonly lastSynthesisByFingerprint = new Map<string, number>();

  constructor(options: ProceduralSkillSynthesizerOptions = {}) {
    this.engine = options.engine ?? new ZavorthSkillLearningEngine();
    this.catalog = options.catalog ?? new SkillCatalogService();
    this.skillLibraryRoot = options.skillLibraryRoot ?? path.join(process.cwd(), 'skill-library', '_synthesized');
    this.minDistinctTools = options.minDistinctTools ?? DEFAULT_MIN_DISTINCT_TOOLS;
    this.cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS;
    this.now = options.now ?? Date.now;
  }

  public async maybeSynthesize(candidate: SkillSynthesisCandidate): Promise<SkillSynthesisOutcome> {
    const gate = this.gateCandidate(candidate);
    if (!gate.pass) return { synthesized: false, skillName: null, exportDir: null, reason: gate.reason };
    let pkg: SynthesizedSkillPackage;
    try {
      pkg = await this.engine.synthesizeSkillFromTrajectory(candidate.trajectory, {
        domainContext: candidate.domainContext,
        scrubSecrets: true,
      });
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      return { synthesized: false, skillName: null, exportDir: null, reason: `synthesis-failed: ${reason}` };
    }
    if (this.hasOverlappingSkill(pkg)) {
      return { synthesized: false, skillName: pkg.name, exportDir: null, reason: 'duplicate-of-catalog-skill' };
    }
    let exportDir: string;
    try {
      exportDir = await this.engine.exportToSkillDirectory(pkg, path.join(this.skillLibraryRoot, pkg.name));
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      return { synthesized: false, skillName: pkg.name, exportDir: null, reason: `export-failed: ${reason}` };
    }
    this.lastSynthesisByFingerprint.set(this.fingerprint(candidate), this.now());
    if (this.lastSynthesisByFingerprint.size > 500) {
      const oldest = this.lastSynthesisByFingerprint.keys().next().value;
      if (oldest) this.lastSynthesisByFingerprint.delete(oldest);
    }
    logger.info(`[ProceduralSkillSynthesizer] synthesized reviewable skill "${pkg.name}" for task ${candidate.taskId}.`);
    return { synthesized: true, skillName: pkg.name, exportDir, reason: 'synthesized-for-review' };
  }

  private gateCandidate(candidate: SkillSynthesisCandidate): { pass: boolean; reason: string } {
    if (!candidate.succeeded) return { pass: false, reason: 'task-not-successful' };
    if (!Array.isArray(candidate.trajectory) || candidate.trajectory.length < 2) {
      return { pass: false, reason: 'trajectory-too-short' };
    }
    const distinctTools = new Set<string>();
    for (const turn of candidate.trajectory) {
      for (const call of turn.toolCalls || []) {
        if (call.name) distinctTools.add(call.name);
      }
    }
    if (distinctTools.size < this.minDistinctTools) return { pass: false, reason: 'insufficient-tool-diversity' };
    const fingerprint = this.fingerprint(candidate);
    const last = this.lastSynthesisByFingerprint.get(fingerprint) || 0;
    if (this.now() - last < this.cooldownMs) return { pass: false, reason: 'cooldown-active' };
    return { pass: true, reason: 'eligible' };
  }

  private fingerprint(candidate: SkillSynthesisCandidate): string {
    const tools = new Set<string>();
    for (const turn of candidate.trajectory) {
      for (const call of turn.toolCalls || []) {
        if (call.name) tools.add(call.name);
      }
    }
    return [...tools].sort().join('+');
  }

  private hasOverlappingSkill(pkg: SynthesizedSkillPackage): boolean {
    let entries: Array<{ name: string; searchText?: string }> = [];
    try {
      entries = this.catalog.listEntries() as Array<{ name: string; searchText?: string }>;
    } catch {
      return false;
    }
    const pkgTools = new Set((pkg.frontmatter['tools'] as string[] || []).map((name) => String(name).toLowerCase()));
    const pkgName = pkg.name.toLowerCase();
    for (const entry of entries) {
      if (entry.name.toLowerCase() === pkgName) return true;
      const haystack = `${entry.name} ${entry.searchText || ''}`.toLowerCase();
      if (pkgTools.size >= 2 && [...pkgTools].every((tool) => haystack.includes(tool))) return true;
    }
    return false;
  }
}
