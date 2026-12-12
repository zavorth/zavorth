import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { McpManifestWriterService } from '../ecosystem/mcp/McpManifestWriterService.js';
import { McpSecurityGuard } from '../ecosystem/mcp/McpSecurityGuard.js';
import { findUnsafeSkillTextIssue } from '../ecosystem/skills/SkillContentScannerService.js';
import { SkillRollback } from '../ecosystem/skills/marketplace/SkillRollback.js';
import { assertPublicHttpTargetAllowed } from '../security/EgressGuard.js';
import {
  BUILTIN_TEMPLATES,
  type TemplateDefinition,
  type TemplateIntegrationDefinition,
} from './TemplatesCatalogData.js';

export interface TemplateCatalogEntry {
  readonly id: string;
  readonly category: string;
  readonly channel: 'builtin';
  readonly nameKey: string;
  readonly summaryKey: string;
  readonly color: string;
  readonly shape: string;
  readonly contents: {
    readonly skills: readonly string[];
    readonly integrations: readonly string[];
    readonly automations: readonly string[];
    readonly hasInstructions: boolean;
  };
}

export interface TemplateRequirement {
  readonly kind: 'env';
  readonly owner: string;
  readonly key: string;
}

export interface TemplateCreateItem {
  readonly kind: 'agent' | 'skill' | 'mcp' | 'automation';
  readonly id: string;
}

export interface TemplateRiskSummary {
  readonly integrationId: string;
  readonly riskLevel: string;
  readonly blocked: boolean;
  readonly summary: string;
}

export interface TemplateReviewPlan {
  readonly operation: 'add';
  readonly templateId: string;
  /** SHA-256 of the canonical template definition; apply refuses a mismatch. */
  readonly planIntegrity: string;
  readonly creates: readonly TemplateCreateItem[];
  readonly requirements: readonly TemplateRequirement[];
  readonly risks: readonly TemplateRiskSummary[];
}

/**
 * The subset of a template the operator chose to install. An omitted list
 * means "everything in that group"; an empty list means "none of it". The
 * agent instructions themselves are not selectable — they are the agent.
 */
export interface TemplateSelection {
  readonly skills?: readonly string[];
  readonly integrations?: readonly string[];
  readonly automations?: readonly string[];
}

export interface TemplateItemReceipt {
  readonly kind: TemplateCreateItem['kind'];
  readonly id: string;
  readonly status: 'added' | 'updated' | 'blocked' | 'failed';
  readonly detail?: string;
}

export interface TemplateBotDefinition {
  readonly id: string;
  readonly name: string;
  readonly instructions: string;
  readonly color: string;
  readonly shape: string;
}

export interface TemplateApplyResult {
  readonly ok: boolean;
  readonly agentId: string | null;
  readonly status: 'applied' | 'partial' | 'blocked';
  readonly readiness: { readonly ready: boolean; readonly requirements: readonly TemplateRequirement[] };
  readonly receipts: readonly TemplateItemReceipt[];
  readonly botDefinition?: TemplateBotDefinition;
  readonly error?: string;
}

export interface TemplateSchedulerEngine {
  scheduleTaskAsync: (
    prompt: string,
    schedule: string,
    userId: string,
    options?: { intentText?: string; delivery?: string },
  ) => Promise<{ id: string }>;
}

export interface TemplatesServiceDeps {
  readonly projectRoot?: string;
  readonly manifestWriter?: McpManifestWriterService;
  readonly guard?: McpSecurityGuard;
  readonly schedulerEngine?: TemplateSchedulerEngine | null;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly now?: () => Date;
}

const AGENT_ID_PREFIX = 'template-';
const SLUG_RE = /^[a-z0-9-]+$/;

function templateDigest(def: TemplateDefinition): string {
  return crypto.createHash('sha256').update(JSON.stringify(def)).digest('hex');
}

function agentIdFor(templateId: string): string {
  return `${AGENT_ID_PREFIX}${templateId}`;
}

export class TemplatesService {
  private readonly projectRoot: string;
  private readonly manifestWriter: McpManifestWriterService;
  private readonly guard: McpSecurityGuard;
  private readonly schedulerEngine: TemplateSchedulerEngine | null;
  private readonly env: Readonly<Record<string, string | undefined>>;
  private readonly now: () => Date;

  public constructor(deps: TemplatesServiceDeps = {}) {
    this.projectRoot = deps.projectRoot ?? process.cwd();
    this.manifestWriter = deps.manifestWriter ?? new McpManifestWriterService();
    this.guard = deps.guard ?? new McpSecurityGuard();
    this.schedulerEngine = deps.schedulerEngine ?? null;
    this.env = deps.env ?? {};
    this.now = deps.now ?? (() => new Date());
  }

  public listCatalog(): TemplateCatalogEntry[] {
    return BUILTIN_TEMPLATES.map((def) => ({
      id: def.id,
      category: def.category,
      channel: 'builtin' as const,
      nameKey: `templates.${def.id}.name`,
      summaryKey: `templates.${def.id}.summary`,
      color: def.color,
      shape: def.shape,
      contents: {
        skills: def.contents.skills.map((s) => s.slug),
        integrations: def.contents.integrations.map((i) => i.id),
        automations: def.contents.automations.map((a) => a.name),
        hasInstructions: def.contents.instructions.trim().length > 0,
      },
    }));
  }

  public getTemplate(id: string): TemplateDefinition | null {
    return BUILTIN_TEMPLATES.find((def) => def.id === id) ?? null;
  }

  private requirementsFor(
    def: TemplateDefinition,
    integrations: readonly TemplateIntegrationDefinition[] = def.contents.integrations,
  ): TemplateRequirement[] {
    const requirements: TemplateRequirement[] = [];
    for (const integration of integrations) {
      for (const key of integration.envKeys ?? []) {
        if (!this.env[key] || !String(this.env[key]).trim()) {
          requirements.push({ kind: 'env', owner: integration.id, key });
        }
      }
    }
    return requirements;
  }

  private createsFor(def: TemplateDefinition, contents: TemplateDefinition['contents'] = def.contents): TemplateCreateItem[] {
    return [
      { kind: 'agent', id: agentIdFor(def.id) },
      ...contents.skills.map((s) => ({ kind: 'skill' as const, id: s.slug })),
      ...contents.integrations.map((i) => ({ kind: 'mcp' as const, id: i.id })),
      ...contents.automations.map((a) => ({ kind: 'automation' as const, id: a.name })),
    ];
  }

  /**
   * Resolves the operator's selection against the template definition.
   * Unknown identifiers are reported, never silently dropped, so apply can
   * refuse a selection that does not belong to this template.
   */
  private contentsFor(
    def: TemplateDefinition,
    selection?: TemplateSelection,
  ): { contents: TemplateDefinition['contents']; unknown: string[] } {
    const unknown: string[] = [];
    const pick = <T>(items: readonly T[], chosen: readonly string[] | undefined, keyOf: (item: T) => string): T[] => {
      if (!chosen) return [...items];
      const wanted = new Set(chosen);
      const known = new Set(items.map(keyOf));
      for (const id of wanted) {
        if (!known.has(id)) unknown.push(id);
      }
      return items.filter((item) => wanted.has(keyOf(item)));
    };
    return {
      contents: {
        instructions: def.contents.instructions,
        skills: pick(def.contents.skills, selection?.skills, (s) => s.slug),
        integrations: pick(def.contents.integrations, selection?.integrations, (i) => i.id),
        automations: pick(def.contents.automations, selection?.automations, (a) => a.name),
      },
      unknown,
    };
  }

  private async riskFor(integration: TemplateIntegrationDefinition): Promise<TemplateRiskSummary> {
    if (integration.transport === 'stdio') {
      const risk = this.guard.assess({
        id: integration.id,
        command: integration.command ?? '',
        args: [...(integration.args ?? [])],
        env: {},
        source: 'user',
      });
      return {
        integrationId: integration.id,
        riskLevel: risk.riskLevel,
        blocked: risk.blocked,
        summary: risk.summary,
      };
    }
    try {
      await assertPublicHttpTargetAllowed(integration.url ?? '', {
        allowHttp: true,
        serviceName: 'McpInstall',
      });
      return { integrationId: integration.id, riskLevel: 'low', blocked: false, summary: 'Remote HTTP MCP server assessed.' };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return { integrationId: integration.id, riskLevel: 'critical', blocked: true, summary: message };
    }
  }

  public async buildPlan(id: string, selection?: TemplateSelection): Promise<TemplateReviewPlan | null> {
    const def = this.getTemplate(id);
    if (!def) return null;
    const { contents } = this.contentsFor(def, selection);
    const risks: TemplateRiskSummary[] = [];
    for (const integration of contents.integrations) {
      risks.push(await this.riskFor(integration));
    }
    return {
      operation: 'add',
      templateId: def.id,
      planIntegrity: templateDigest(def),
      creates: this.createsFor(def, contents),
      requirements: this.requirementsFor(def, contents.integrations),
      risks,
    };
  }

  private async resolveScheduler(): Promise<TemplateSchedulerEngine> {
    if (this.schedulerEngine) return this.schedulerEngine;
    const mod = await import('../execution/infrastructure/composition/SchedulerEngineComposition.js');
    return mod.resolveSchedulerEngineOnce() as TemplateSchedulerEngine;
  }

  public async apply(input: {
    readonly id: string;
    readonly agentName?: string;
    readonly planIntegrity?: string;
    readonly confirmRisk?: boolean;
    readonly selection?: TemplateSelection;
    readonly userId?: string;
  }): Promise<TemplateApplyResult> {
    const def = this.getTemplate(input.id);
    const requirements = def ? this.requirementsFor(def) : [];
    if (!def) {
      return {
        ok: false,
        agentId: null,
        status: 'blocked',
        readiness: { ready: false, requirements },
        receipts: [],
        error: `Unknown template "${input.id}".`,
      };
    }
    const { contents, unknown } = this.contentsFor(def, input.selection);
    if (unknown.length > 0) {
      return {
        ok: false,
        agentId: null,
        status: 'blocked',
        readiness: { ready: false, requirements: this.requirementsFor(def, contents.integrations) },
        receipts: [],
        error: `Selection items do not belong to template "${def.id}": ${unknown.join(', ')}.`,
      };
    }
    const selectedRequirements = this.requirementsFor(def, contents.integrations);
    if (input.planIntegrity && input.planIntegrity !== templateDigest(def)) {
      return {
        ok: false,
        agentId: null,
        status: 'blocked',
        readiness: { ready: false, requirements },
        receipts: [],
        error: 'Template changed since the review plan. Re-run the review.',
      };
    }

    const receipts: TemplateItemReceipt[] = [];
    const agentId = agentIdFor(def.id);

    // Agent instructions file (durable; the bot profile is persisted by the
    // desktop from botDefinition so it appears in the Bots surface).
    try {
      const agentDir = path.join(this.projectRoot, 'data', 'agents', agentId);
      const existed = fs.existsSync(path.join(agentDir, 'AGENTS.md'));
      fs.mkdirSync(agentDir, { recursive: true });
      fs.writeFileSync(path.join(agentDir, 'AGENTS.md'), def.contents.instructions, 'utf8');
      receipts.push({ kind: 'agent', id: agentId, status: existed ? 'updated' : 'added' });
    } catch (err: unknown) {
      receipts.push({
        kind: 'agent',
        id: agentId,
        status: 'failed',
        detail: err instanceof Error ? err.message : String(err),
      });
    }

    // Skills as SKILL.md files (same writer shape as marketplace custom skill).
    for (const skill of contents.skills) {
      const slug = skill.slug.trim().toLowerCase();
      if (!SLUG_RE.test(slug)) {
        receipts.push({ kind: 'skill', id: skill.slug, status: 'failed', detail: 'Invalid skill slug.' });
        continue;
      }
      const markdown = [
        '---',
        `name: ${skill.name}`,
        `description: ${skill.description}`,
        '---',
        '',
        skill.instructions,
        '',
      ].join('\n');
      const unsafe = findUnsafeSkillTextIssue(markdown);
      if (unsafe && input.confirmRisk !== true) {
        receipts.push({ kind: 'skill', id: slug, status: 'blocked', detail: unsafe.message });
        continue;
      }
      try {
        const skillDir = path.join(this.projectRoot, 'data', 'skills', slug);
        if (fs.existsSync(skillDir)) {
          new SkillRollback().createBackup(skillDir, slug, `pre-template-${Date.now()}`);
        }
        fs.mkdirSync(skillDir, { recursive: true });
        fs.writeFileSync(path.join(skillDir, 'SKILL.md'), markdown, 'utf8');
        receipts.push({ kind: 'skill', id: slug, status: 'added' });
      } catch (err: unknown) {
        receipts.push({
          kind: 'skill',
          id: slug,
          status: 'failed',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // Integrations (MCP servers) via guard + manifest writer.
    for (const integration of contents.integrations) {
      const risk = await this.riskFor(integration);
      if (risk.blocked && input.confirmRisk !== true) {
        receipts.push({ kind: 'mcp', id: integration.id, status: 'blocked', detail: risk.summary });
        continue;
      }
      const envTemplates: Record<string, string> = {};
      for (const key of integration.envKeys ?? []) {
        envTemplates[key] = `\${env:${key}}`;
      }
      const entry =
        integration.transport === 'stdio'
          ? {
              id: integration.id,
              enabled: true,
              transport: 'stdio' as const,
              command: integration.command ?? '',
              args: [...(integration.args ?? [])],
              ...(Object.keys(envTemplates).length > 0 ? { env: envTemplates } : {}),
            }
          : {
              id: integration.id,
              enabled: true,
              transport: integration.transport,
              url: integration.url ?? '',
            };
      const writeRes = this.manifestWriter.writeEntry(entry);
      if (!writeRes.ok) {
        receipts.push({ kind: 'mcp', id: integration.id, status: 'failed', detail: writeRes.error });
      } else {
        receipts.push({ kind: 'mcp', id: integration.id, status: writeRes.mode === 'updated' ? 'updated' : 'added' });
      }
    }

    // Automations via the unified scheduler engine (cron.manage semantics).
    if (contents.automations.length > 0) {
      try {
        const engine = await this.resolveScheduler();
        const userId = input.userId?.trim() || 'web-operator';
        for (const automation of contents.automations) {
          try {
            const task = await engine.scheduleTaskAsync(automation.prompt, automation.cron, userId, {
              intentText: automation.name,
              delivery: 'app',
            });
            receipts.push({ kind: 'automation', id: automation.name, status: 'added', detail: task.id });
          } catch (err: unknown) {
            receipts.push({
              kind: 'automation',
              id: automation.name,
              status: 'failed',
              detail: err instanceof Error ? err.message : String(err),
            });
          }
        }
      } catch (err: unknown) {
        for (const automation of contents.automations) {
          receipts.push({
            kind: 'automation',
            id: automation.name,
            status: 'failed',
            detail: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    const hasFailure = receipts.some((r) => r.status === 'failed' || r.status === 'blocked');
    const agentReceipt = receipts.find((r) => r.kind === 'agent');
    const agentOk = agentReceipt !== undefined && agentReceipt.status !== 'failed';
    const botDefinition: TemplateBotDefinition = {
      id: agentId,
      name: input.agentName?.trim() || def.id,
      instructions: def.contents.instructions,
      color: def.color,
      shape: def.shape,
    };
    return {
      ok: agentOk && !hasFailure,
      agentId: agentOk ? agentId : null,
      status: hasFailure ? 'partial' : 'applied',
      readiness: { ready: selectedRequirements.length === 0 && !hasFailure, requirements: selectedRequirements },
      receipts,
      ...(agentOk ? { botDefinition } : {}),
    };
  }
}
