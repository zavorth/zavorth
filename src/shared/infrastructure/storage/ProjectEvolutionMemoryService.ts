/**
 * Project Evolution Memory Service.
 * Persists and evolves project-specific engineering conventions, preferences, and architectural rules.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { logger } from '../../../logger.js';

export type MemoryRuleStatus = 'active' | 'superseded';

export interface MemoryRule {
  id: string;
  category: 'architecture' | 'code_style' | 'security' | 'testing' | 'general';
  rule: string;
  learnedAt: string;
  source: 'user_explicit' | 'agent_learned';
  /**
   * Truth-maintenance status. Legacy rules persisted without this field are
   * treated as active on read.
   */
  status?: MemoryRuleStatus;
  /** Identifier of the rule that superseded this one (archival chain). */
  supersededBy?: string;
  /** ISO timestamp of the archival moment. */
  supersededAt?: string;
  /** Optional human-readable reason captured at archival time. */
  supersededReason?: string;
}

export interface ListRulesOptions {
  /** Include archived (superseded) rules in the listing. Defaults to false. */
  includeSuperseded?: boolean;
}

export class ProjectEvolutionMemoryService {
  private static rules: MemoryRule[] = [];
  private static initialized = false;
  /** Monotonic suffix so two rules added in the same millisecond stay distinct. */
  private static sequence = 0;

  private static getMemoryFilePath(): string {
    const localDir = path.join(process.cwd(), '.zavorth');
    if (!fs.existsSync(localDir)) {
      try {
        fs.mkdirSync(localDir, { recursive: true });
      } catch {
        return path.join(os.homedir(), '.zavorth', 'project_memory.json');
      }
    }
    return path.join(localDir, 'project_memory.json');
  }

  private static init(): void {
    if (this.initialized) return;
    this.initialized = true;

    // Load default baseline rules adhering to clean-code
    this.rules = [
      {
        id: 'mem_clean_1',
        category: 'architecture',
        rule: 'Always adhere to modular SOLID architecture and avoid monolithic files.',
        learnedAt: new Date().toISOString(),
        source: 'user_explicit',
      },
      {
        id: 'mem_clean_2',
        category: 'code_style',
        rule: 'Enforce strict TypeScript types and eliminate unnecessary comments and dead code.',
        learnedAt: new Date().toISOString(),
        source: 'user_explicit',
      },
    ];

    const filePath = this.getMemoryFilePath();
    if (fs.existsSync(filePath)) {
      try {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const data: MemoryRule[] = JSON.parse(raw);
        if (Array.isArray(data) && data.length > 0) {
          this.rules = data;
        }
      } catch (error) { logger.debug('Fallback to baseline', error); }
    }
  }

  /**
   * Adds a new learned rule to the project memory.
   */
  static addRule(category: MemoryRule['category'], ruleText: string): MemoryRule {
    this.init();
    const rule: MemoryRule = {
      id: `mem_${Date.now()}_${this.sequence++}`,
      category,
      rule: ruleText.trim(),
      learnedAt: new Date().toISOString(),
      source: 'user_explicit',
    };

    this.rules.push(rule);
    this.saveToDisk();
    return rule;
  }

  /**
   * Lists all currently remembered rules.
   * Archived (superseded) rules are excluded by default; pass
   * `{ includeSuperseded: true }` to inspect the archival history.
   */
  static listRules(options: ListRulesOptions = {}): MemoryRule[] {
    this.init();
    if (options.includeSuperseded) {
      return [...this.rules];
    }
    return this.rules.filter((r) => (r.status ?? 'active') === 'active');
  }

  /**
   * Archives a rule (truth maintenance) instead of deleting it.
   * The rule stays on disk with `status: 'superseded'`, the successor
   * reference, and the archival timestamp. Returns true when the rule was
   * found and marked as superseded by the given successor.
   */
  static supersedeRule(supersededRuleId: string, successorRuleId: string, reason?: string): boolean {
    this.init();
    const target = this.rules.find((r) => r.id === supersededRuleId);
    if (!target) {
      return false;
    }

    // Idempotent: already archived by the same successor.
    if ((target.status ?? 'active') === 'superseded' && target.supersededBy === successorRuleId) {
      return true;
    }

    target.status = 'superseded';
    target.supersededBy = successorRuleId;
    target.supersededAt = new Date().toISOString();
    if (reason) {
      target.supersededReason = reason;
    }
    this.saveToDisk();
    return true;
  }

  /**
   * Deletes a rule by its identifier.
   */
  static deleteRule(id: string): boolean {
    this.init();
    const initialLen = this.rules.length;
    this.rules = this.rules.filter((r) => r.id !== id);
    if (this.rules.length !== initialLen) {
      this.saveToDisk();
      return true;
    }
    return false;
  }

  /**
   * Generates formatted prompt context with all active learned rules.
   * Archived (superseded) rules never leak into the system prompt.
   */
  static getSystemPromptMemoryContext(): string {
    this.init();
    const activeRules = this.rules.filter((r) => (r.status ?? 'active') === 'active');
    if (activeRules.length === 0) return '';

    const lines: string[] = ['[Project Evolution Memory & Learned Conventions]:'];
    activeRules.forEach((r, idx) => {
      lines.push(`${idx + 1}. [${r.category.toUpperCase()}]: ${r.rule}`);
    });

    return lines.join('\n');
  }

  /**
   * Clears rules for testing or reset.
   */
  static clearRules(): void {
    this.rules = [];
    this.initialized = false;
    try {
      const filePath = this.getMemoryFilePath();
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (error) { logger.debug('Ignore', error); }
  }

  private static saveToDisk(): void {
    try {
      const filePath = this.getMemoryFilePath();
      fs.writeFileSync(filePath, JSON.stringify(this.rules, null, 2), 'utf-8');
    } catch (error) { logger.debug('Non-blocking disk write', error); }
  }
}
