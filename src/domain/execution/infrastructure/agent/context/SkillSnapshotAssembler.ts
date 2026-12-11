import {
  CanonicalSkillLoader,
  type SkillDisclosureIndexEntry,
  type SkillDisclosureView,
} from '../../../../../domain/ecosystem/skills/CanonicalSkillLoader.js';
import { wrapUntrustedContent } from '../../../../../domain/security/UntrustedContent.js';

import {
  SkillQuarantinePolicy,
  summarizeImportedCapabilityTrust,
  createImportedCapabilityRiskReport,
  type ImportedCapabilityRiskReport,
  type ImportedCapabilityTrustState,
  type ImportedCapabilityTrustSummary,
} from '../../../../../runtime/agent/security/index.js';
import { sanitizeTrustPlaneText } from '../../../../../contracts/security/TrustPlaneTextContract.js';
import type { CanonicalColdContextInput } from './CanonicalSessionContextAssembler.js';
import { asErrorLike, errorMessage } from '../../../../../utils/errorLike.js';
import { ProgressiveDisclosureService, type DisclosureLevel } from '../../../../sessions/application/ProgressiveDisclosureService.js';
import { ContextDisciplineService } from '../../../../governance/infrastructure/telemetry/ContextDisciplineService.js';
import type { ICapabilitySearchPort } from '../../../../../domain/ecosystem/domain/contracts/ICapabilitySearchPort.js';
import type { SkillManifest } from '../../../../memory/application/context-engine/SkillScanner.js';
import { bindSkillDeclaredTools } from '../../../application/SkillExecutorBindingService.js';
import { ComposedCapabilitySearchAdapter } from '../../../../../domain/ecosystem/infrastructure/retrieval/ComposedCapabilitySearchAdapter.js';

export type SkillSnapshotScanner = Pick<CanonicalSkillLoader, 'listDisclosureIndex' | 'viewSkill'>;
export type SkillSnapshotQuarantinePolicy = Pick<SkillQuarantinePolicy, 'evaluate'>;

export type SkillSnapshotAssemblerOptions = {
  scanner?: SkillSnapshotScanner | null;
  quarantinePolicy?: SkillSnapshotQuarantinePolicy | null;
  capabilitySearchPort?: ICapabilitySearchPort | null;
  progressiveDisclosureService?: ProgressiveDisclosureService | null;
  contextDisciplineService?: ContextDisciplineService | null;
  userId?: string | null;
};

export type SkillSnapshotAssemblerInput = {
  directories?: string[] | null;
  manifests?: SkillManifest[] | null;
  maxPromptChars?: number;
  metadata?: Record<string, unknown>;
  userId?: string | null;
  disclosureLevel?: DisclosureLevel | null;
};

export type SkillSnapshotEntry = {
  id: string;
  directory: string;
  toolCount: number;
  toolNames: string[];
  hasToolsMarkdown: boolean;
  hasEntryPoint: boolean;
  trustState: ImportedCapabilityTrustState;
  quarantined: boolean;
  riskReport: ImportedCapabilityRiskReport;
  metadata: Record<string, unknown>;
  summary: string | null;
  disclosureIndexEntry: SkillDisclosureIndexEntry;
  fullPromptLoaded: boolean;
};

export type SkillSnapshot = {
  status: 'available' | 'unavailable' | 'failed';
  skillCount: number;
  toolCount: number;
  trustSummary: ImportedCapabilityTrustSummary;
  skills: SkillSnapshotEntry[];
  cold: Pick<CanonicalColdContextInput, 'skillPrompt' | 'metadata'>;
  metadata: Record<string, unknown>;
  disclosureLevel: DisclosureLevel;
  deferredSkillNames: string[];
};

function normalizeText(value: unknown): string {
  return String(value ?? '').trim();
}

function normalizeDirectories(directories: string[] | null | undefined): string[] {
  return Array.from(new Set(
    (directories || [])
      .map(normalizeText)
      .filter(Boolean),
  ));
}

function normalizeRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function summarizeMarkdown(value: string | null): string | null {
  const firstLine = normalizeText(
    String(value || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean),
  );
  return firstLine ? sanitizeTrustPlaneText(firstLine, { maxChars: 240 }) : null;
}

function toolName(tool: unknown): string | null {
  const record = normalizeRecord(tool);
  const name = normalizeText(record.name);
  return name || null;
}

function normalizeToolNames(values: unknown): string[] {
  if (!Array.isArray(values)) {
    return [];
  }
  return Array.from(new Set(
    values
      .map((value) => sanitizeTrustPlaneText(normalizeText(value), { maxChars: 120 }))
      .filter(Boolean),
  ));
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }
  return `${value.slice(0, Math.max(0, maxLength - 3)).trim()}...`;
}

const LEVEL_ORDER: DisclosureLevel[] = ['basic', 'intermediate', 'advanced', 'expert'];

export class SkillSnapshotAssembler {
  private readonly scanner: SkillSnapshotScanner;
  private readonly quarantinePolicy: SkillSnapshotQuarantinePolicy;
  private readonly capabilitySearchPort: ICapabilitySearchPort;
  private readonly progressiveDisclosureService: ProgressiveDisclosureService;
  private readonly contextDisciplineService: ContextDisciplineService;
  private readonly defaultUserId: string;

  constructor(options: SkillSnapshotAssemblerOptions = {}) {
    this.scanner = options.scanner || new CanonicalSkillLoader({ quiet: true });
    this.quarantinePolicy = options.quarantinePolicy || new SkillQuarantinePolicy();
    this.capabilitySearchPort = options.capabilitySearchPort || new ComposedCapabilitySearchAdapter();
    this.progressiveDisclosureService = options.progressiveDisclosureService || new ProgressiveDisclosureService();
    this.contextDisciplineService = options.contextDisciplineService || new ContextDisciplineService();
    this.defaultUserId = options.userId || 'default-user';
  }

  public assemble(input: SkillSnapshotAssemblerInput = {}): SkillSnapshot {
    const userId = input.userId || this.defaultUserId;
    const maxPromptChars = Math.max(240, input.maxPromptChars || 1800);

    // Get user's disclosure level
    const disclosureLevel = input.disclosureLevel ?? this.progressiveDisclosureService.getLevel(userId);
    const levelIndex = LEVEL_ORDER.indexOf(disclosureLevel);

    try {
      // Load compact disclosure index (metadata only, no skill bodies)
      const disclosureIndex = this.scanner.listDisclosureIndex({ quiet: true });

      // Filter skills by user's disclosure level
      const availableFeatures = this.progressiveDisclosureService.getAvailableFeatures(userId);
      const filteredIndex = this.filterSkillsByDisclosureLevel(disclosureIndex, levelIndex, availableFeatures);

      // Build compact prompt from metadata only
      const manifestSkills = Array.isArray(input.manifests)
        ? input.manifests.map((manifest) => this.toEntryFromManifest(manifest))
        : null;
      const skills = manifestSkills ?? filteredIndex.map((entry) => this.toEntry(entry));
      const toolCount = skills.reduce((total, skill) => total + skill.toolCount, 0);
      const trustSummary = summarizeImportedCapabilityTrust(skills);
      const riskReports = skills.map((skill) => skill.riskReport);
      const status = skills.length > 0 ? 'available' : 'unavailable';

      // Get deferred skill names (skills not visible at current level)
      const allSkillNames = new Set(disclosureIndex.map((entry) => entry.name));
      const visibleSkillNames = new Set(filteredIndex.map((entry) => entry.name));
      const deferredSkillNames = [...allSkillNames].filter((name) => !visibleSkillNames.has(name));

      // Build context discipline snapshot using canonical skill metadata
      const skillBytesInPrompt = this.estimateSkillPromptBytes(skills);
      const disciplineSnapshot = this.contextDisciplineService.buildSnapshot({
        visibleToolCount: toolCount,
        skillBytesInPrompt,
      });

      const metadata: Record<string, unknown> = {
        ...(input.metadata || {}),
        source: 'CanonicalSkillLoader',
        directories: normalizeDirectories(input.directories),
        status,
        skillCount: skills.length,
        toolCount,
        trustSummary,
        riskReports,
        toolExposureGatedBySkillSnapshot: false,
        disclosureLevel,
        deferredSkillCount: deferredSkillNames.length,
        contextDiscipline: disciplineSnapshot,
      };

      // Store deferred skill names for use in buildPrompt
      this.deferredSkillNames = deferredSkillNames;

      return {
        status,
        skillCount: skills.length,
        toolCount,
        trustSummary,
        skills,
        cold: {
          skillPrompt: status === 'available' ? this.buildPrompt(skills, maxPromptChars) : null,
          metadata,
        },
        metadata,
        disclosureLevel,
        deferredSkillNames,
      };
    } catch (error: unknown) {
      asErrorLike(error);
      const failedTrustSummary: ImportedCapabilityTrustSummary = {
        trusted: 0,
        safe: 0,
        quarantined: 0,
      };

      const metadata: Record<string, unknown> = {
        ...(input.metadata || {}),
        source: 'CanonicalSkillLoader',
        directories: normalizeDirectories(input.directories),
        status: 'failed',
        error: errorMessage(error),
        trustSummary: failedTrustSummary,
        riskReports: [],
        toolExposureGatedBySkillSnapshot: false,
        disclosureLevel,
        deferredSkillCount: 0,
      };

      return {
        status: 'failed',
        skillCount: 0,
        toolCount: 0,
        trustSummary: failedTrustSummary,
        skills: [],
        cold: {
          skillPrompt: null,
          metadata,
        },
        metadata,
        disclosureLevel,
        deferredSkillNames: [],
      };
    }
  }

  /**
   * Load full skill body on-demand after selection.
   * This is the progressive disclosure "view" operation.
   */
  public async loadSkillBody(skillName: string, includeSupportFiles = true): Promise<SkillDisclosureView | null> {
    return this.scanner.viewSkill(skillName, { includeSupportFiles, quiet: true });
  }

  /**
   * Search skills using the capability search port.
   */
  public async searchSkills(query: string, options?: { limit?: number }): Promise<readonly { capabilityId: string; score: number }[]> {
    return this.capabilitySearchPort.search(query, { limit: options?.limit ?? 10 });
  }

  /**
   * Get the current user's disclosure level.
   */
  public getDisclosureLevel(userId?: string): DisclosureLevel {
    return this.progressiveDisclosureService.getLevel(userId || this.defaultUserId);
  }

  /**
   * Promote user to next disclosure level (opt-in).
   */
  public promoteDisclosureLevel(userId?: string): DisclosureLevel {
    return this.progressiveDisclosureService.promoteLevel(userId || this.defaultUserId);
  }

  /**
   * Record user activity to potentially unlock new disclosure levels.
   */
  public recordActivity(
    userId: string,
    activityType: 'conversation' | 'skill-use' | 'channel-use' | 'custom-skill',
    metadata?: Record<string, unknown>,
  ): string[] {
    return this.progressiveDisclosureService.recordActivity(userId, activityType, metadata);
  }

  private filterSkillsByDisclosureLevel(
    index: SkillDisclosureIndexEntry[],
    levelIndex: number,
    availableFeatures: string[],
  ): SkillDisclosureIndexEntry[] {
    // For now, show all skills at intermediate+ level, gate advanced skills at basic level
    // This can be enhanced with more sophisticated feature-based gating
    if (levelIndex >= 1) { // intermediate and above
      return index;
    }

    // Basic level: only show core/trusted skills (no imported/experimental)
    return index.filter((entry) => {
      // Show skills from trusted sources at basic level
      return entry.sourceTrust === 'trusted' || entry.sourceId === 'workspace-agents';
    });
  }

  private estimateSkillPromptBytes(skills: SkillSnapshotEntry[]): number {
    // Estimate bytes based on compact metadata (not full bodies)
    let bytes = 0;
    for (const skill of skills) {
      // Each skill entry in prompt: name + trust state + tool names + summary
      bytes += skill.id.length;
      bytes += skill.trustState.length;
      bytes += skill.toolNames.join(', ').length;
      if (skill.summary) {
        bytes += skill.summary.length;
      }
      bytes += 50; // overhead for formatting
    }
    return bytes;
  }

  private toEntryFromManifest(manifest: SkillManifest): SkillSnapshotEntry {
    const declared = (manifest.toolDefinitions || [])
      .map(toolName)
      .map((name) => (name ? sanitizeTrustPlaneText(name, { maxChars: 120 }) : null))
      .filter((name): name is string => Boolean(name));

    // only surface resolved executors to the model (no phantom names).
    const binding = bindSkillDeclaredTools(declared, { useKnownCatalog: true });
    const toolNames = binding.resolvedToolNames.length > 0
      ? binding.resolvedToolNames.map((n) => sanitizeTrustPlaneText(n, { maxChars: 120 }))
      : declared.length > 0
        ? ['zavorth_action', 'plugin_suggest'].map((n) => sanitizeTrustPlaneText(n, { maxChars: 120 }))
        : [];

    const riskReport: ImportedCapabilityRiskReport = {
      ...this.quarantinePolicy.evaluate(manifest),
      toolNames,
      declaredToolNames: declared,
      toolBindSummary: {
        direct: binding.direct.length,
        aliased: binding.aliased.length,
        gateway: binding.gateway.length,
        unresolved: binding.unresolved.length,
      },
    };

    const summary = summarizeMarkdown(manifest.toolsMarkdown);

    return {
      id: sanitizeTrustPlaneText(normalizeText(manifest.id), { maxChars: 120 }),
      directory: normalizeText(manifest.directory),
      toolCount: toolNames.length,
      toolNames,
      hasToolsMarkdown: Boolean(normalizeText(manifest.toolsMarkdown)),
      hasEntryPoint: Boolean(normalizeText(manifest.entryPoint)),
      trustState: riskReport.trustState,
      quarantined: riskReport.quarantined,
      riskReport,
      metadata: {
        ...normalizeRecord(manifest.metadata),
        executorBindings: binding.bindings,
      },
      summary,
      disclosureIndexEntry: {
        name: sanitizeTrustPlaneText(normalizeText(manifest.id), { maxChars: 120 }),
        description: summary ?? '',
        bundleTags: [],
        supportFileCount: 0,
        dirPath: normalizeText(manifest.directory),
        skillFilePath: '',
        toolNames,
      },
      fullPromptLoaded: false,
    };
  }

  private toEntry(disclosureEntry: SkillDisclosureIndexEntry): SkillSnapshotEntry {
    const trustState = this.mapSourceTrustToState(disclosureEntry.sourceTrust);
    const quarantined = disclosureEntry.sourceTrust === 'blocked';
    // The manifest lists the tools the skill may expose; the cold prompt stays
    // metadata-only, but the trust gate needs the names to block them.
    const toolNames = normalizeToolNames(disclosureEntry.toolNames);

    const riskReport = {
      ...createImportedCapabilityRiskReport({
        kind: 'skill',
        id: disclosureEntry.name,
        trustState,
        reasons: quarantined ? ['source-blocked'] : [`source-${disclosureEntry.sourceTrust || 'unknown'}`],
      }),
      ...(toolNames.length > 0 ? { toolNames } : {}),
    };

    const entry: SkillSnapshotEntry = {
      id: sanitizeTrustPlaneText(normalizeText(disclosureEntry.name), { maxChars: 120 }),
      directory: normalizeText(disclosureEntry.dirPath),
      toolCount: toolNames.length,
      toolNames,
      hasToolsMarkdown: toolNames.length > 0,
      hasEntryPoint: false,
      trustState: riskReport.trustState,
      quarantined: riskReport.quarantined,
      riskReport,
      metadata: {
        sourceId: disclosureEntry.sourceId,
        sourceLabel: disclosureEntry.sourceLabel,
        bundleTags: disclosureEntry.bundleTags,
        supportFileCount: disclosureEntry.supportFileCount,
        skillFilePath: disclosureEntry.skillFilePath,
      },
      summary: disclosureEntry.description
        ? sanitizeTrustPlaneText(disclosureEntry.description, { maxChars: 240 })
        : null,
      disclosureIndexEntry: disclosureEntry,
      fullPromptLoaded: false,
    };

    return entry;
  }

  private mapSourceTrustToState(sourceTrust?: string): ImportedCapabilityTrustState {
    switch (sourceTrust) {
      case 'trusted':
        return 'trusted';
      case 'review':
        return 'safe';
      case 'blocked':
        return 'quarantined';
      default:
        return 'safe';
    }
  }

  private buildPrompt(skills: SkillSnapshotEntry[], maxPromptChars: number): string {
    const lines = [
      'AVAILABLE SKILLS (progressive disclosure):',
      'Resolved executors; do not invent tool names outside the runtime list.',
      'Full skill bodies loaded on-demand after selection.',
      ...skills.map((skill) => {
        const tools = skill.quarantined ? 'tools hidden until review'
          : skill.toolNames.length > 0
            ? skill.toolNames.join(', ')
            : 'tools available on-demand';
        const prefix = sanitizeTrustPlaneText(`- ${skill.id} [${skill.trustState}]: ${tools}`, {
          maxChars: 600,
        });
        if (!skill.summary) {
          return prefix;
        }
        const wrappedSummary = wrapUntrustedContent('untrusted_skill_content', skill.summary, {
          skill_id: skill.id,
          source: 'skill_disclosure_index',
        }).replace(/\n/g, ' ');
        return `${prefix} - summary: ${wrappedSummary}`;
      }),
    ];

    // Note about deferred skills
    if (this.deferredSkillNames && this.deferredSkillNames.length > 0) {
      lines.push(`\n... ${this.deferredSkillNames.length} additional skill(s) available at higher disclosure levels.`);
    }

    return truncate(lines.join('\n'), maxPromptChars);
  }

  private deferredSkillNames: string[] = [];
}