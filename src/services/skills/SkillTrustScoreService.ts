import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import {
  SkillPackageService,
  type SkillSummary,
  type SkillRevision,
  type SkillMutationReview,
} from './SkillPackageService.js';

export type SkillTrustDecision = 'allowlist' | 'review' | 'archive';

export type SkillTrustScore = {
  skillId: string;
  score: number;
  decision: SkillTrustDecision;
  signals: {
    maintenance: number;
    freshness: number;
    contentSafety: number;
    state: number;
  };
  enabled: boolean;
  contentHash: string;
};

export type SkillTriageReceiptEntry = {
  skillId: string;
  root: SkillSummary['root'];
  directory: string;
  score: number;
  action: 'kept' | 'archived';
};

export type SkillTriageReceipt = {
  receiptId: string;
  generatedAt: string;
  duplicateGroupCount: number;
  archivedCount: number;
  groups: Array<{
    contentHash: string;
    entries: SkillTriageReceiptEntry[];
  }>;
};

export interface SkillTrustScoreServiceOptions {
  readonly packages?: SkillPackageService;
  readonly stateDir?: string;
  readonly now?: () => Date;
}

const FRESHNESS_HALF_LIFE_DAYS = 60;
const MAINTENANCE_WEIGHT_PER_REVISION = 0.1;
const MAINTENANCE_CAP = 0.3;
const FRESHNESS_CAP = 0.3;
const CONTENT_SAFETY_BASE = 0.4;
const STATE_PENALTY_DISABLED = 0.25;
const ALLOWLIST_THRESHOLD = 0.7;
const REVIEW_THRESHOLD = 0.4;

/**
 * Skill trust score.
 *
 * One score per skill over the unified namespace, computed from disk-level
 * signals only: revision history (maintenance), SKILL.md age (freshness
 * with exponential decay), content risk markers (safety), and enabled state.
 * The bands decide allowlist, review, or archive — the same decision the
 * curation loop applies. Duplicate triage groups auto-generated skills by
 * content hash, keeps the highest scoring copy, archives the rest through
 * the review-gated mutation pipeline, and writes a durable receipt.
 */
export class SkillTrustScoreService {
  private static defaultService: SkillTrustScoreService | null = null;

  private readonly packages: SkillPackageService;
  private readonly stateDir: string;
  private readonly now: () => Date;

  constructor(options: SkillTrustScoreServiceOptions = {}) {
    this.packages = options.packages ?? SkillPackageService.getDefault();
    this.stateDir = options.stateDir ?? path.join(process.cwd(), 'data', 'runtime', 'skill-packages');
    this.now = options.now ?? (() => new Date());
  }

  public static getDefault(): SkillTrustScoreService {
    if (!this.defaultService) {
      this.defaultService = new SkillTrustScoreService();
    }
    return this.defaultService;
  }

  public scoreSkill(skill: SkillSummary, content: string, revisions: SkillRevision[]): SkillTrustScore {
    const ageDays = this.ageInDays(skill.directory);
    const freshness = Math.max(
      0,
      FRESHNESS_CAP * Math.pow(0.5, ageDays / FRESHNESS_HALF_LIFE_DAYS),
    );
    const maintenance = Math.min(MAINTENANCE_CAP, revisions.length * MAINTENANCE_WEIGHT_PER_REVISION);
    const contentSafety = Math.max(0, CONTENT_SAFETY_BASE - this.contentRiskPenalty(content));
    const state = skill.enabled ? 0 : -STATE_PENALTY_DISABLED;
    const raw = freshness + maintenance + contentSafety + state;
    const score = Math.max(0, Math.min(1, raw));
    return {
      skillId: skill.id,
      score: Number(score.toFixed(3)),
      decision: this.decide(score),
      signals: {
        maintenance: Number(maintenance.toFixed(3)),
        freshness: Number(freshness.toFixed(3)),
        contentSafety: Number(contentSafety.toFixed(3)),
        state,
      },
      enabled: skill.enabled,
      contentHash: hashContent(content),
    };
  }

  public scoreAll(query?: string): Array<SkillTrustScore & { skill: SkillSummary }> {
    const scored: Array<SkillTrustScore & { skill: SkillSummary }> = [];
    for (const skill of this.packages.listSkills(query)) {
      const read = this.packages.readSkill(skill.id);
      if (!read) continue;
      scored.push({ ...this.scoreSkill(skill, read.content, this.packages.listRevisions(skill.id)), skill });
    }
    return scored.sort((a, b) => b.score - a.score);
  }

  public async triageDuplicateAutoSkills(review: SkillMutationReview): Promise<SkillTriageReceipt> {
    const autoSkills = this.scoreAll().filter((entry) => entry.skill.id.startsWith('auto_'));
    const groups = new Map<string, Array<SkillTrustScore & { skill: SkillSummary }>>();
    for (const entry of autoSkills) {
      const bucket = groups.get(entry.contentHash) ?? [];
      bucket.push(entry);
      groups.set(entry.contentHash, bucket);
    }

    const receipt: SkillTriageReceipt = {
      receiptId: `triage-${randomUUID()}`,
      generatedAt: this.now().toISOString(),
      duplicateGroupCount: 0,
      archivedCount: 0,
      groups: [],
    };

    for (const [contentHash, bucket] of groups) {
      if (bucket.length < 2) continue;
      receipt.duplicateGroupCount += 1;
      const ordered = [...bucket].sort((a, b) => b.score - a.score);
      const entries: SkillTriageReceiptEntry[] = [];
      for (let index = 0; index < ordered.length; index += 1) {
        const entry = ordered[index];
        const keep = index === 0;
        if (!keep && entry.skill.enabled) {
          await this.packages.disableSkill(entry.skill.id, review);
          receipt.archivedCount += 1;
        } else if (!keep) {
          receipt.archivedCount += 1;
        }
        entries.push({
          skillId: entry.skill.id,
          root: entry.skill.root,
          directory: entry.skill.directory,
          score: entry.score,
          action: keep ? 'kept' : 'archived',
        });
      }
      receipt.groups.push({ contentHash, entries });
    }

    this.writeReceipt(receipt);
    return receipt;
  }

  private decide(score: number): SkillTrustDecision {
    if (score >= ALLOWLIST_THRESHOLD) return 'allowlist';
    if (score >= REVIEW_THRESHOLD) return 'review';
    return 'archive';
  }

  private contentRiskPenalty(content: string): number {
    let penalty = 0;
    if (/```(bash|sh|shell|powershell)/i.test(content)) penalty += 0.15;
    const urlMatches = content.match(/https?:\/\//g);
    if (urlMatches) penalty += Math.min(0.1, urlMatches.length * 0.05);
    if (/(api[_-]?key|secret|token|password)\s*[:=]/i.test(content)) penalty += 0.15;
    if (/\b(rm\s+-rf|curl\s+.*\|\s*(ba)?sh|sudo\b)/i.test(content)) penalty += 0.2;
    return penalty;
  }

  private ageInDays(directory: string): number {
    const skillMd = path.join(directory, 'SKILL.md');
    if (!fs.existsSync(skillMd)) {
      return 0;
    }
    const modifiedAt = fs.statSync(skillMd).mtimeMs;
    return Math.max(0, (this.now().getTime() - modifiedAt) / (24 * 60 * 60 * 1000));
  }

  private writeReceipt(receipt: SkillTriageReceipt): void {
    fs.mkdirSync(path.join(this.stateDir, 'triage'), { recursive: true });
    fs.writeFileSync(
      path.join(this.stateDir, 'triage', 'auto-receipt.json'),
      JSON.stringify(receipt, null, 2),
      'utf-8',
    );
  }
}

function hashContent(content: string): string {
  return createHash('sha256').update(content).digest('hex').substring(0, 16);
}
