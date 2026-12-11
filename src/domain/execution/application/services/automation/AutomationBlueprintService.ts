/**
 * Automation Blueprint Service.
 * Pre-configured, parameterized automation templates for recurring scheduled
 * agent tasks. Each blueprint carries typed form fields the surfaces render;
 * instantiation interpolates the operator's values into the prompt.
 */

export interface AutomationBlueprintField {
  name: string;
  type: 'enum' | 'text' | 'time' | 'weekdays';
  label: string;
  default: string | null;
  options: string[];
  optional: boolean;
  /** When false, options are suggestions — any value is accepted. */
  strict: boolean;
  help: string;
}

export interface AutomationBlueprint {
  id: string;
  name: string;
  category: 'maintenance' | 'security' | 'devops' | 'observability';
  description: string;
  defaultCron: string;
  prompt: string;
  suggestedTools: string[];
  safetyLevel: 'safe' | 'attention' | 'danger';
  fields: AutomationBlueprintField[];
}

export interface ScheduledBlueprintTask {
  id: string;
  blueprintId: string;
  name: string;
  cronExpression: string;
  prompt: string;
  enabled: boolean;
  createdAt: string;
  lastRunAt?: string;
  nextRunAt?: string;
}

const FIELD_BRANCH = {
  name: 'branch_filter',
  type: 'enum' as const,
  label: 'Branch filter',
  default: 'all',
  options: ['all', 'main', 'develop'],
  optional: false,
  strict: false,
  help: 'Which branches the audit covers.',
};

const FIELD_PACKAGE_MANAGER = {
  name: 'package_manager',
  type: 'enum' as const,
  label: 'Package manager',
  default: 'npm',
  options: ['npm', 'pip', 'cargo'],
  optional: false,
  strict: false,
  help: 'Which dependency ecosystem to audit.',
};

const FIELD_SEVERITY = {
  name: 'severity_threshold',
  type: 'enum' as const,
  label: 'Minimum severity',
  default: 'medium',
  options: ['low', 'medium', 'high', 'critical'],
  optional: false,
  strict: false,
  help: 'Only report advisories at or above this level.',
};

const FIELD_UPDATE_TYPE = {
  name: 'update_type',
  type: 'enum' as const,
  label: 'Update scope',
  default: 'minor',
  options: ['patch', 'minor', 'major'],
  optional: false,
  strict: false,
  help: 'What level of dependency updates to suggest.',
};

const FIELD_DISK_THRESHOLD = {
  name: 'disk_threshold',
  type: 'text' as const,
  label: 'Disk usage threshold (%)',
  default: '80',
  options: [],
  optional: false,
  strict: false,
  help: 'Alert when disk usage exceeds this percentage.',
};

export class AutomationBlueprintService {
  private static blueprints: AutomationBlueprint[] = [
    {
      id: 'git_hygiene',
      name: 'Git Hygiene & Branch Audit',
      category: 'devops',
      description: 'Scans the repository for uncommitted changes, dangling stashes, and generates a concise health summary.',
      defaultCron: '0 9 * * 1-5',
      prompt:
        'Check git status across {branch_filter} branches, list any uncommitted files or unpushed commits, audit branch health, and summarize repository state.',
      suggestedTools: ['execute_command', 'zavorth_checkpoint', 'zavorth_bm25_search'],
      safetyLevel: 'safe',
      fields: [FIELD_BRANCH],
    },
    {
      id: 'security_audit',
      name: 'Dependency & Security Policy Audit',
      category: 'security',
      description: 'Runs package dependency vulnerability audits and verifies network egress policy compliance.',
      defaultCron: '0 3 * * *',
      prompt:
        'Run {package_manager} dependency vulnerability checks, inspect {severity_threshold}+ advisories, and verify network policy rules.',
      suggestedTools: ['execute_command', 'zavorth_lsp_diagnostics'],
      safetyLevel: 'safe',
      fields: [FIELD_PACKAGE_MANAGER, FIELD_SEVERITY],
    },
    {
      id: 'dependency_freshness',
      name: 'Dependency Outdated & Upgrade Advisor',
      category: 'maintenance',
      description: 'Checks package manager for outdated dependencies and provides non-breaking upgrade suggestions.',
      defaultCron: '0 8 * * 1',
      prompt:
        'Check for outdated packages at the {update_type} level, analyze changelogs for breaking changes, and summarize recommended safe updates.',
      suggestedTools: ['execute_command'],
      safetyLevel: 'safe',
      fields: [FIELD_UPDATE_TYPE],
    },
    {
      id: 'system_health_digest',
      name: 'System Health & Scratch Cleanup',
      category: 'observability',
      description: 'Inspects disk usage, dead scratch directories, active background tasks, and reports system health.',
      defaultCron: '0 */4 * * *',
      prompt:
        'Inspect background task states, check memory and disk health (alert above {disk_threshold}%), clean transient scratch files, and report system diagnostics.',
      suggestedTools: ['zavorth_power_lock', 'execute_command'],
      safetyLevel: 'safe',
      fields: [FIELD_DISK_THRESHOLD],
    },
    {
      id: 'workspace_doc_sync',
      name: 'Contract & Documentation Sync Gate',
      category: 'devops',
      description: 'Verifies that public API exports match documentation, README files, and typescript declarations.',
      defaultCron: '0 18 * * 5',
      prompt:
        'Audit workspace exports against README and documentation, verify no broken links or stale contracts exist, and report status.',
      suggestedTools: ['zavorth_bm25_search', 'zavorth_lsp_diagnostics'],
      safetyLevel: 'safe',
      fields: [],
    },
  ];

  private static scheduledTasks = new Map<string, ScheduledBlueprintTask>();

  /**
   * Returns all available automation blueprints.
   */
  static listBlueprints(): AutomationBlueprint[] {
    return [...this.blueprints];
  }

  /**
   * Retrieves a specific blueprint by ID.
   */
  static getBlueprint(id: string): AutomationBlueprint | null {
    const cleanId = id.trim().toLowerCase();
    return this.blueprints.find((b) => b.id.toLowerCase() === cleanId) || null;
  }

  /**
   * Interpolates operator-supplied field values into a prompt template.
   * Unknown placeholders pass through untouched; missing optional values fall
   * back to the field's default.
   */
  static renderPrompt(
    blueprint: Pick<AutomationBlueprint, 'prompt' | 'fields'>,
    values: Record<string, string>,
  ): string {
    return blueprint.prompt.replace(/\{(\w+)\}/g, (match, fieldName: string) => {
      const field = blueprint.fields.find((f) => f.name === fieldName);
      const value = String(values[fieldName] ?? field?.default ?? '').trim();
      return value || match;
    });
  }

  /**
   * Instantiates a blueprint into an active scheduled task with the
   * operator's field values baked into the prompt.
   */
  static scheduleBlueprint(
    blueprintId: string,
    cronOverride?: string,
    values: Record<string, string> = {},
  ): ScheduledBlueprintTask {
    const blueprint = this.getBlueprint(blueprintId);
    if (!blueprint) {
      throw new Error(`Automation blueprint not found: '${blueprintId}'`);
    }

    const taskId = `task_${blueprint.id}_${Date.now()}`;
    const scheduled: ScheduledBlueprintTask = {
      id: taskId,
      blueprintId: blueprint.id,
      name: blueprint.name,
      cronExpression: cronOverride || blueprint.defaultCron,
      prompt: this.renderPrompt(blueprint, values),
      enabled: true,
      createdAt: new Date().toISOString(),
    };

    this.scheduledTasks.set(taskId, scheduled);
    return scheduled;
  }

  /**
   * Registers an externally built scheduled task (e.g. persona routine
   * mirrors whose blueprint is not in the static catalog).
   */
  static registerScheduledTask(task: ScheduledBlueprintTask): ScheduledBlueprintTask {
    this.scheduledTasks.set(task.id, task);
    return task;
  }

  /**
   * Lists all active scheduled blueprint tasks.
   */
  static listScheduledTasks(): ScheduledBlueprintTask[] {
    return Array.from(this.scheduledTasks.values());
  }

  /**
   * Cancels a scheduled task.
   */
  static cancelScheduledTask(taskId: string): boolean {
    return this.scheduledTasks.delete(taskId);
  }

  /**
   * Clears all scheduled tasks (for testing).
   */
  static reset(): void {
    this.scheduledTasks.clear();
  }
}
