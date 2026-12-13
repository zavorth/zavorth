import { logger } from '../../../logger.js';
import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import { config, isJestWorker } from '../../../shared/config/index.js';
import {
  SkillBundleService,
} from './SkillBundleService.js';
import {
  SkillProvenanceService,
} from './SkillProvenanceService.js';
import {
  SkillSourceRegistryService,
  type SkillSourceRegistryEntry,
} from '../infrastructure/skills/SkillSourceRegistryService.js';
import { SkillTrustPolicyService } from '../infrastructure/skills/SkillTrustPolicyService.js';
import { readDeclaredSkillToolNames } from './CognitiveFirewallSkillProjection.js';

import type {
  SkillImportAuditReference,
  SkillLicensePolicyDecision,
  SkillMetadata,
  SkillProvenanceMetadata,
  SkillRiskAssessment,
  SkillSupportFile,
  SkillSupportFileKind,
} from './SkillCatalogContract.js';


import { LicensePolicyService } from './LicensePolicyService.js';
import { SkillRiskScoringService } from './SkillRiskScoringService.js';
import {
  formatSkillFrontmatterIssues,
  skillFrontmatterSchema,
} from './SkillFrontmatterSchema.js';
import { ZavorthPathCompactor } from './ZavorthPathCompactor.js';const BLOCKED_ROOT_SUPPORT_FILES = new Set([
  'SKILL.md',
  'ATTRIBUTION.md',
  'ORIGIN.md',
  'ORIGIN.json',
  'EXTERNAL_SOURCE.json',
  'metadata.json',
  'OMNI_ENHANCED.json',
  'LICENSE',
  'LICENSE.md',
  'LICENSE.txt',
]);
const SUPPORT_DIRECTORIES: Array<{ name: string; kind: SkillSupportFileKind }> = [
  { name: 'references', kind: 'reference' },
  { name: 'steps', kind: 'step' },
  { name: 'examples', kind: 'example' },
  { name: 'agents', kind: 'agent' },
];
const SUPPORTED_TEXT_EXTENSIONS = new Set(['.md', '.txt']);
export type { SkillMetadata } from './SkillCatalogContract.js';

type LoadSkillOptions = {
  includeSupportFiles?: boolean;
  quiet?: boolean;
};

export type SkillDisclosureIndexEntry = {
  name: string;
  description: string;
  sourceId?: string;
  sourceLabel?: string;
  sourceTrust?: string;
  bundleTags: string[];
  supportFileCount: number;
  dirPath: string;
  skillFilePath: string;
  /** Tool names the skill declares in its manifest; used by the trust gate. */
  toolNames: string[];
};

export type SkillDisclosureView = {
  metadata: SkillMetadata;
  prompt: string;
  supportFilesIncluded: boolean;
};

type CanonicalSkillLoaderRuntime = {
  sourceRegistryService?: Pick<SkillSourceRegistryService, 'listSearchSources'>;
  skillTrustPolicyService?: Pick<SkillTrustPolicyService, 'evaluateSource' | 'evaluateSkill'>;
  skillBundleService?: Pick<SkillBundleService, 'resolveBundleTags'>;
  skillProvenanceService?: Pick<SkillProvenanceService, 'buildProvenance'>;
  licensePolicyService?: Pick<LicensePolicyService, 'evaluateClassification'>;
  skillRiskScoringService?: Pick<SkillRiskScoringService, 'assessImport'>;
  quiet?: boolean;
};

/**
 * CanonicalSkillLoader — the single canonical skill loader of the Zavorth
 * ecosystem (F4-3b unification): reads skills approved by registry/policy and
 * aggregates support material. Source resolution is declarative, controlled by
 * `config/skill-sources.json` and `config/skill-allowlist.json`; frontmatter
 * is validated against the canonical Zod schema. The legacy Cognitive
 * Firewall bridge loader was consolidated into this loader plus
 * `CognitiveFirewallSkillProjection`.
 */
export class CanonicalSkillLoader {
  private static loadCache = new Map<string, { timestamp: number; skills: SkillMetadata[] }>();
  private readonly sourceRegistry: Pick<SkillSourceRegistryService, 'listSearchSources'>;
  private readonly trustPolicy: Pick<SkillTrustPolicyService, 'evaluateSource' | 'evaluateSkill'>;
  private readonly bundleService: Pick<SkillBundleService, 'resolveBundleTags'>;
  private readonly provenanceService: Pick<SkillProvenanceService, 'buildProvenance'>;
  private readonly licensePolicyService: Pick<LicensePolicyService, 'evaluateClassification'>;
  private readonly riskScoringService: Pick<SkillRiskScoringService, 'assessImport'>;
  private readonly quiet: boolean;
  private readonly hasCustomRuntime: boolean;

  constructor(runtime: CanonicalSkillLoaderRuntime = {}) {
    this.hasCustomRuntime = Boolean(
      runtime.sourceRegistryService
      || runtime.skillTrustPolicyService
      || runtime.skillBundleService
      || runtime.skillProvenanceService
      || runtime.licensePolicyService
      || runtime.skillRiskScoringService,
    );
    this.sourceRegistry = runtime.sourceRegistryService || new SkillSourceRegistryService();
    this.trustPolicy = runtime.skillTrustPolicyService || new SkillTrustPolicyService();
    this.bundleService = runtime.skillBundleService || new SkillBundleService();
    this.provenanceService = runtime.skillProvenanceService || new SkillProvenanceService();
    this.licensePolicyService = runtime.licensePolicyService || new LicensePolicyService();
    this.riskScoringService = runtime.skillRiskScoringService || new SkillRiskScoringService();
    this.quiet = runtime.quiet === true;
    this.ensureSkillsDirs();
  }

  private ensureSkillsDirs(): void {
    for (const source of this.getSearchSources()) {
      if (!source.createIfMissing) {
        continue;
      }

      if (!fs.existsSync(source.absolutePath)) {
        fs.mkdirSync(source.absolutePath, { recursive: true });
        if (!this.quiet) {
          logger.info(`Skill directory created: ${source.absolutePath}`);
        }
      }
    }
  }

  private getSearchSources(): SkillSourceRegistryEntry[] {
    return this.sourceRegistry.listSearchSources();
  }

  private buildDefaultCacheKey(sources: SkillSourceRegistryEntry[], includeSupportFiles: boolean): string {
    const policyFile = path.join(config.projectRoot, 'config', 'skill-allowlist.json');
    const policyMtime = fs.statSync(policyFile, { throwIfNoEntry: false })?.mtimeMs ?? -1;
    const sourcesSignature = sources
      .map((source) => {
        const dirMtime = fs.statSync(source.absolutePath, { throwIfNoEntry: false })?.mtimeMs ?? -1;
        return `${source.id}:${source.absolutePath}:${source.trust}:${source.enabled}:${dirMtime}`;
      })
      .join('|');
    return `${includeSupportFiles}:${config.skillsGovernanceMode}:${policyMtime}:${sourcesSignature}`;
  }

  public loadAll(options: LoadSkillOptions = {}): SkillMetadata[] {
    const skillMap = new Map<string, SkillMetadata>();
    const includeSupportFiles = options.includeSupportFiles !== false;
    const quiet = options.quiet === true;
    const searchSources = this.getSearchSources();
    const cacheKey = !this.hasCustomRuntime ? this.buildDefaultCacheKey(searchSources, includeSupportFiles) : null;
    const cacheTtlMs = isJestWorker() ? 30_000 : 5_000;

    if (cacheKey) {
      const cached = CanonicalSkillLoader.loadCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < cacheTtlMs) {
        return cached.skills;
      }
    }

    for (const source of this.orderSourcesByPrecedence(searchSources)) {
      const sourceDecision = this.trustPolicy.evaluateSource(source.id);
      if (!sourceDecision.allowed) {
        if (!quiet) {
          logger.warn(`Skill source blocked before intake: ${source.id} (${sourceDecision.reason})`);
        }
        continue;
      }

      if (!fs.existsSync(source.absolutePath)) {
        continue;
      }

      for (const skillDir of this.discoverSkillDirectories(source)) {
        const skillName = path.basename(skillDir);
        const skillFile = path.join(skillDir, 'SKILL.md');

        if (!fs.existsSync(skillFile)) {
          if (!quiet) {
            logger.warn(`Skill without SKILL.md ignored: ${skillName}`);
          }
          continue;
        }

        try {
          const metadata = this.parseSkillFile(skillFile, skillDir, source, includeSupportFiles);
          if (!metadata) {
            continue;
          }

          const skillDecision = this.trustPolicy.evaluateSkill(source.id, metadata.name);
          if (!skillDecision.allowed) {
            if (!quiet) {
              logger.warn(`Skill blocked by allowlist: ${metadata.name} (${skillDecision.reason})`);
            }
            continue;
          }

          if (skillMap.has(metadata.name)) {
            const winner = skillMap.get(metadata.name) as SkillMetadata;
            const identical = this.hasIdenticalSkillBody(winner.skillFilePath, metadata.skillFilePath);
            if (identical) {
              if (!quiet) {
                logger.info(`Skill duplicate ignored: ${metadata.name} (identical copy in ${metadata.sourceId})`);
              }
            } else if (!quiet) {
              logger.warn(
                `Skill shadowed: ${metadata.name} from ${winner.sourceId} wins over ${metadata.sourceId} `
                + `by source precedence (${winner.skillFilePath} over ${metadata.skillFilePath})`,
              );
            }
            continue;
          }

          skillMap.set(metadata.name, metadata);
          if (!quiet) {
            logger.info(`Skill loaded: ${metadata.name}`);
          }
        } catch (error: unknown) {if (!quiet) {
            logger.warn(`Failed to load skill "${skillName}": ${error}`);
          }
        }
      }
    }

    const skills = Array.from(skillMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'en')
    );

    if (cacheKey) {
      CanonicalSkillLoader.loadCache.set(cacheKey, { timestamp: Date.now(), skills });
    }

    if (!quiet) {
      logger.info(`Total skills loaded: ${skills.length}`);
    }
    return skills;
  }

  public listDisclosureIndex(options: Omit<LoadSkillOptions, 'includeSupportFiles'> = {}): SkillDisclosureIndexEntry[] {
    return this.loadAll({ ...options, includeSupportFiles: false }).map((skill) => ({
      name: skill.name,
      description: skill.description,
      sourceId: skill.sourceId,
      sourceLabel: skill.sourceLabel,
      sourceTrust: skill.sourceTrust,
      bundleTags: skill.bundleTags || [],
      supportFileCount: skill.supportFiles?.length || skill.supportFilePaths.length,
      dirPath: skill.dirPath,
      skillFilePath: skill.skillFilePath,
      toolNames: readDeclaredSkillToolNames(skill.dirPath),
    }));
  }

  public viewSkill(name: string, options: LoadSkillOptions = {}): SkillDisclosureView | null {
    const includeSupportFiles = options.includeSupportFiles === true;
    const skill = this.loadAll({
      quiet: options.quiet,
      includeSupportFiles,
    }).find((entry) => entry.name === name);

    if (!skill) {
      return null;
    }

    return {
      metadata: skill,
      prompt: includeSupportFiles ? this.buildSkillPrompt(skill) : this.getSkillContent(skill.dirPath),
      supportFilesIncluded: includeSupportFiles,
    };
  }

  private orderSourcesByPrecedence(sources: SkillSourceRegistryEntry[]): SkillSourceRegistryEntry[] {
    const trustRank: Record<string, number> = { trusted: 0, review: 1, blocked: 2 };
    const rankOf = (source: SkillSourceRegistryEntry): number => trustRank[source.trust] ?? 3;
    return sources
      .map((source, index) => ({ source, index }))
      .sort((left, right) => {
        const rankDelta = rankOf(left.source) - rankOf(right.source);
        return rankDelta !== 0 ? rankDelta : left.index - right.index;
      })
      .map((entry) => entry.source);
  }

  private hasIdenticalSkillBody(leftPath: string, rightPath: string): boolean {
    const normalizeBody = (filePath: string): string => {
      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const body = raw.replace(/^---[\s\S]*?---/, '');
        return body.replace(/\s+/g, ' ').trim();
      } catch (error: unknown) {
        return '';
      }
    };
    const left = normalizeBody(leftPath);
    const right = normalizeBody(rightPath);
    return left.length > 0 && left === right;
  }

  private discoverSkillDirectories(source: SkillSourceRegistryEntry): string[] {
    if (!this.shouldDiscoverNestedSkills(source)) {
      return fs.readdirSync(source.absolutePath, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => path.join(source.absolutePath, entry.name));
    }

    const results: string[] = [];
    const visit = (dir: string, depth: number): void => {
      if (depth > 6) {
        return;
      }
      const skillFile = path.join(dir, 'SKILL.md');
      if (depth > 0 && fs.existsSync(skillFile)) {
        results.push(dir);
        return;
      }
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch (error: unknown) {
        logger.debug('[CanonicalSkillLoader] Skipping unreadable directory during skill scan', { dir, error });
        return;
      }
      for (const entry of entries) {
        if (!entry.isDirectory()) {
          continue;
        }
        if (entry.name.startsWith('.') || entry.name === 'node_modules') {
          continue;
        }
        visit(path.join(dir, entry.name), depth + 1);
      }
    };

    visit(source.absolutePath, 0);
    return results;
  }

  private shouldDiscoverNestedSkills(source: SkillSourceRegistryEntry): boolean {
    const normalizedPath = source.path.replace(/\\/g, '/').replace(/\/+$/g, '');
    return source.id === 'workspace-imported-library'
      || normalizedPath.endsWith('skill-library/imported');
  }

  public getSkillContent(skillDirPath: string): string {
    const skillFile = path.join(skillDirPath, 'SKILL.md');
    return this.readPromptFile(skillFile, true);
  }

  public buildSkillPrompt(skill: SkillMetadata): string {
    const sections: string[] = [];
    const mainContent = this.readPromptFile(skill.skillFilePath, true);

    if (mainContent) {
      sections.push(mainContent);
    }

    for (const supportFilePath of skill.supportFilePaths) {
      const content = this.readPromptFile(supportFilePath);
      if (!content) {
        continue;
      }

      const relativePath = path.relative(skill.dirPath, supportFilePath).replace(/\\/g, '/');
      sections.push(`## Support material: ${relativePath}\n${content}`);
    }

    return sections.join('\n\n').trim();
  }

  private parseSkillFile(
    filePath: string,
    dirPath: string,
    source: SkillSourceRegistryEntry,
    includeSupportFiles: boolean,
  ): SkillMetadata | null {
    const raw = this.readRawFile(filePath);
    const frontmatterDocument = this.readFrontmatterDocument(raw);
    if (!frontmatterDocument) {
      logger.warn(`SKILL.md without YAML frontmatter: ${filePath}`);
      return null;
    }

    const validated = skillFrontmatterSchema.safeParse(frontmatterDocument);
    if (!validated.success) {
      logger.warn(
        `Skill skipped by structural frontmatter validation: ${filePath} `
        + `(${formatSkillFrontmatterIssues(validated.error.issues)})`,
      );
      return null;
    }
    const frontmatter = validated.data;

    const provenance = this.enrichProvenance(
      source,
      this.provenanceService.buildProvenance(source, dirPath),
    );
    const supportFiles = includeSupportFiles ? this.collectSupportFiles(dirPath, frontmatter.name, source) : [];
    const bundleTags = this.bundleService.resolveBundleTags({
      name: frontmatter.name,
      description: frontmatter.description,
      supportFileCount: supportFiles.length,
      provenance,
    });

    return {
      name: frontmatter.name,
      displayName: frontmatter.displayName,
      description: frontmatter.description,
      aliases: frontmatter.aliases ?? [],
      dirPath,
      displayDirPath: ZavorthPathCompactor.compact(dirPath),
      skillFilePath: filePath,
      displaySkillFilePath: ZavorthPathCompactor.compact(filePath),
      supportFilePaths: supportFiles.map((entry) => entry.path),
      displaySupportFilePaths: supportFiles.map((entry) => ZavorthPathCompactor.compact(entry.path)),
      supportFiles: supportFiles.map((entry) => ({
        ...entry,
        displayPath: ZavorthPathCompactor.compact(entry.path),
      })),
      sourceId: source.id,
      sourceLabel: source.label,
      sourceKind: source.kind,
      sourceTrust: source.trust,
      sourceRegistrySource: source.registrySource,
      license: provenance.license,
      bundleTags,
      provenance,
      risk: provenance.risk || null,
      licensePolicy: provenance.licensePolicy || null,
      audit: provenance.audit || null,
    };
  }

  private enrichProvenance(
    source: SkillSourceRegistryEntry,
    provenance: SkillProvenanceMetadata,
  ): SkillProvenanceMetadata {
    let licensePolicy = provenance.licensePolicy || this.buildFallbackLicensePolicy(provenance.license);
    let risk = provenance.risk || this.buildFallbackRisk(source, provenance, licensePolicy);
    const audit = provenance.audit || this.buildFallbackAudit(source, provenance);

    if (
      config.skillsGovernanceMode === 'casual'
      && provenance.imported !== true
      && source.trust === 'trusted'
      && (!licensePolicy || licensePolicy.allowRuntimeUse)
      && (!risk || (risk.level !== 'blocked' && risk.level !== 'high'))
    ) {
      licensePolicy = licensePolicy
        ? {
            ...licensePolicy,
            reviewRequired: false,
            summary: `${licensePolicy.summary} Casual mode removes manual review only after hard blockers pass.`,
          }
        : licensePolicy;
      risk = risk
        ? {
            ...risk,
            reviewRequired: false,
            reasons: [
              ...risk.reasons,
              'Casual mode keeps security and license blockers, but skips manual review for non-blocking skills.',
            ],
          }
        : risk;
    }

    return {
      ...provenance,
      licensePolicy,
      risk,
      audit,
    };
  }

  private buildFallbackLicensePolicy(license: string | null): SkillLicensePolicyDecision | null {
    if (!license) {
      return null;
    }
    return this.licensePolicyService.evaluateClassification({
      license,
      confidence: 'low',
      evidence: ['runtime-fallback'],
    });
  }

  private buildFallbackRisk(
    source: SkillSourceRegistryEntry,
    provenance: SkillProvenanceMetadata,
    licensePolicy: SkillLicensePolicyDecision | null,
  ): SkillRiskAssessment | null {
    if (!provenance.imported) {
      return null;
    }

    return this.riskScoringService.assessImport({
      sourceTrust: source.trust,
      sourceAllowed: true,
      scanIssues: [],
      license: provenance.license,
      licenseConfidence: provenance.license ? 'low' : 'low',
      licensePolicy: licensePolicy || this.licensePolicyService.evaluateClassification({
        license: provenance.license,
        confidence: 'low',
        evidence: ['runtime-fallback'],
      }),
      importableFileCount: 1,
      skippedFileCount: 0,
    });
  }

  private buildFallbackAudit(
    source: SkillSourceRegistryEntry,
    provenance: SkillProvenanceMetadata,
  ): SkillImportAuditReference | null {
    if (!provenance.imported) {
      return null;
    }

    return {
      lastEventId: null,
      trailFilePath: path.join(source.absolutePath, '.zavorth-import-audit.json'),
      lastAction: 'import',
      lastRecordedAt: provenance.importedAt || null,
    };
  }

  private readFrontmatterDocument(raw: string): Record<string, unknown> | null {
    const match = raw.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/);
    if (!match) {
      return null;
    }

    const frontmatterBlock = match[1];
    try {
      const parsed = yaml.load(frontmatterBlock);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch (error: unknown) { logger.debug('fallback for permissive frontmatter parsing', error); }

    // Permissive fallback for YAML that js-yaml cannot parse: scalar fields only.
    // List values (such as aliases) cannot be recovered here and are dropped
    // so that only structurally validated frontmatter ever reaches consumers.
    const fields: Record<string, unknown> = {};
    for (const line of frontmatterBlock.split(/\r?\n/)) {
      const fieldMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (!fieldMatch) {
        continue;
      }
      fields[fieldMatch[1]] = this.normalizeFrontmatterValue(fieldMatch[2]);
    }
    return fields;
  }

  private normalizeFrontmatterValue(value: string): string {
    const trimmed = String(value || '').trim();
    if (!trimmed) {
      return '';
    }
    if (
      (trimmed.startsWith('"') && trimmed.endsWith('"'))
      || (trimmed.startsWith('\'') && trimmed.endsWith('\''))
    ) {
      return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, '\'').trim();
    }
    return trimmed.replace(/\\"/g, '"').replace(/\\'/g, '\'').trim();
  }

  private collectSupportFiles(
    skillDirPath: string,
    skillName: string,
    source: SkillSourceRegistryEntry,
  ): SkillSupportFile[] {
    const supportFiles = new Map<string, SkillSupportFile>();

    for (const entry of fs.readdirSync(skillDirPath, { withFileTypes: true })) {
      if (!entry.isFile()) {
        continue;
      }
      if (!SUPPORTED_TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        continue;
      }
      if (BLOCKED_ROOT_SUPPORT_FILES.has(entry.name)) {
        continue;
      }

      const filePath = path.join(skillDirPath, entry.name);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        this.storeSupportFile(supportFiles, skillDirPath, filePath, 'root');
      }
    }

    for (const directoryEntry of SUPPORT_DIRECTORIES) {
      const directoryPath = path.join(skillDirPath, directoryEntry.name);
      if (!fs.existsSync(directoryPath) || !fs.statSync(directoryPath).isDirectory()) {
        continue;
      }

      for (const filePath of this.collectTextFilesRecursively(directoryPath)) {
        this.storeSupportFile(supportFiles, skillDirPath, filePath, directoryEntry.kind);
      }
    }

    for (const filePath of this.collectExternalSupportFiles(skillDirPath, skillName, source)) {
      this.storeSupportFile(supportFiles, skillDirPath, filePath, 'external');
    }

    return Array.from(supportFiles.values()).sort((a, b) =>
      a.relativePath.localeCompare(b.relativePath, 'en')
    );
  }

  private collectExternalSupportFiles(
    skillDirPath: string,
    skillName: string,
    source: SkillSourceRegistryEntry,
  ): string[] {
    const directories: string[] = [];

    const collected = new Set<string>();
    for (const directoryPath of directories) {
      if (!this.isAllowedExternalSupportDirectory(directoryPath, source)) {
        continue;
      }

      if (!fs.existsSync(directoryPath) || !fs.statSync(directoryPath).isDirectory()) {
        continue;
      }

      for (const filePath of this.collectTextFilesRecursively(directoryPath)) {
        collected.add(filePath);
      }
    }

    return Array.from(collected);
  }

  private storeSupportFile(
    supportFiles: Map<string, SkillSupportFile>,
    skillDirPath: string,
    filePath: string,
    kind: SkillSupportFileKind,
  ): void {
    const normalizedPath = path.resolve(filePath);
    const relativePath = path.relative(skillDirPath, normalizedPath).replace(/\\/g, '/');
    supportFiles.set(normalizedPath, {
      path: normalizedPath,
      relativePath,
      kind,
      external: kind === 'external',
    });
  }

  private isAllowedExternalSupportDirectory(
    directoryPath: string,
    source: SkillSourceRegistryEntry,
  ): boolean {
    const allowedRoots = Array.isArray(source.absoluteAllowedExternalSupportPaths)
      ? source.absoluteAllowedExternalSupportPaths
      : [];
    if (allowedRoots.length === 0) {
      return false;
    }

    const normalizedTarget = path.resolve(directoryPath).toLowerCase();
    return allowedRoots.some((rootPath) => {
      const normalizedRoot = path.resolve(rootPath).toLowerCase();
      return normalizedTarget === normalizedRoot || normalizedTarget.startsWith(`${normalizedRoot}${path.sep}`);
    });
  }

  private collectTextFilesRecursively(directoryPath: string): string[] {
    const collected: string[] = [];
    const entries = fs.readdirSync(directoryPath, { withFileTypes: true });

    for (const entry of entries) {
      const entryPath = path.join(directoryPath, entry.name);

      if (entry.isDirectory()) {
        collected.push(...this.collectTextFilesRecursively(entryPath));
        continue;
      }

      if (SUPPORTED_TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        collected.push(entryPath);
      }
    }

    return collected;
  }

  private readPromptFile(filePath: string, stripFrontmatter = false): string {
    const raw = this.readRawFile(filePath);
    if (!raw) {
      return '';
    }

    if (!stripFrontmatter) {
      return raw.trim();
    }

    const match = raw.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n([\s\S]*)$/);
    if (match) {
      return match[2].trim();
    }

    return raw.trim();
  }

  private readRawFile(filePath: string): string {
    const expandedPath = ZavorthPathCompactor.expand(filePath);
    if (!fs.existsSync(expandedPath)) {
      return '';
    }

    return fs.readFileSync(expandedPath, 'utf-8').replace(/^\uFEFF/, '');
  }
}
