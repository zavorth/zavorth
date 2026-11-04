import path from 'node:path';

import { BaseTool } from '../../ecosystem/tools/BaseTool.js';
import type { ToolDefinition, ILlmProvider } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import {
  HarnessReflectionService,
  JsonFileHarnessLessonStore,
  LlmHarnessProposalAdapter,
  LlmHarnessProbeAdapter,
  type IHarnessApprovalPort,
  type IHarnessLessonStorePort,
  type IHarnessProbePort,
  type IHarnessProposalPort,
  type HarnessBudgetMode,
  type HarnessCase,
  type HarnessComponentKind,
} from '../harness-reflection/index.js';

export interface ReflectHarnessToolOptions {
  readonly provider?: ILlmProvider | null;
  readonly lessonStore?: IHarnessLessonStorePort;
  readonly proposalPort?: IHarnessProposalPort;
  readonly probePort?: IHarnessProbePort;
  readonly approvalPort?: IHarnessApprovalPort | null;
  readonly lessonStorePath?: string;
}

function defaultLessonStorePath(): string {
  const dataDir = process.env.ZAVORTH_DATA_DIR
    ? path.resolve(process.env.ZAVORTH_DATA_DIR)
    : path.resolve(process.cwd(), 'data');
  return path.join(dataDir, 'harness-reflection', 'lessons.json');
}

/**
 * ReflectHarnessTool — lets the agent evaluate one harness component
 * (system prompt or skill) against a concrete interaction case. Modes:
 * silent (read lessons only), light (one proposal + two probes),
 * full (light + budget approval + lesson persistence).
 */
export class ReflectHarnessTool extends BaseTool {
  public readonly name = 'zavorth_reflect_harness';

  public readonly description =
    'Evaluates and improves one harness component (system prompt or skill) against a concrete interaction case. '
    + 'Silent mode reviews existing lessons only. Light mode proposes a revision and compares baseline versus candidate responses. '
    + 'Full mode does the same and asks the user to approve the model probe budget before running.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      mode: {
        type: 'string',
        enum: ['silent', 'light', 'full'],
        description: 'Reflection budget. Default: light.',
      },
      component_kind: {
        type: 'string',
        enum: ['system_prompt', 'skill'],
        description: 'The harness component under evaluation.',
      },
      component_id: {
        type: 'string',
        description: 'Component identifier (e.g. "main" for the system prompt or the skill id).',
      },
      component_text: {
        type: 'string',
        description: 'The current component text as loaded in this context. Required for light and full modes.',
      },
      case_prompt: {
        type: 'string',
        description: 'The interaction case prompt to probe the component against.',
      },
      must_include: {
        type: 'array',
        items: { type: 'string' },
        description: 'Phrases the case response must include for the case to pass.',
      },
      must_not_include: {
        type: 'array',
        items: { type: 'string' },
        description: 'Phrases the case response must not include for the case to pass.',
      },
      reason: {
        type: 'string',
        description: 'Short human-readable motive recorded with full-mode budget approval.',
      },
    },
    required: ['component_kind', 'component_id'],
  };

  private readonly service: HarnessReflectionService;

  constructor(options?: ReflectHarnessToolOptions) {
    super();
    const provider = options?.provider ?? null;
    const proposalPort: IHarnessProposalPort | null = options?.proposalPort
      ?? (provider ? new LlmHarnessProposalAdapter(provider) : null);
    const probePort: IHarnessProbePort | null = options?.probePort
      ?? (provider ? new LlmHarnessProbeAdapter(provider) : null);
    const lessonStore: IHarnessLessonStorePort = options?.lessonStore
      ?? new JsonFileHarnessLessonStore(options?.lessonStorePath ?? defaultLessonStorePath());

    if (!proposalPort || !probePort) {
      throw new Error(
        'ReflectHarnessTool requires a language model provider (or explicit proposal and probe ports); '
        + 'harness reflection must never fabricate model probes.',
      );
    }

    this.service = new HarnessReflectionService({
      proposalPort,
      probePort,
      lessonStore,
      approvalPort: options?.approvalPort ?? null,
    });
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const mode = readMode(args.mode);
    const componentKind = readComponentKind(args.component_kind);
    const componentId = readRequiredString(args.component_id, 'component_id');
    const componentText = typeof args.component_text === 'string' ? args.component_text : '';

    if (mode !== 'silent' && !componentText.trim()) {
      throw new Error(`component_text is required for ${mode} harness reflection.`);
    }

    const harnessCase: HarnessCase = {
      prompt: mode === 'silent'
        ? readOptionalString(args.case_prompt)
        : readRequiredString(args.case_prompt, 'case_prompt'),
      expectations: {
        mustInclude: readStringArray(args.must_include),
        mustNotInclude: readStringArray(args.must_not_include),
      },
    };

    const report = await this.service.reflect({
      mode,
      component: { kind: componentKind, id: componentId },
      componentText,
      harnessCase,
      reason: readOptionalString(args.reason),
    });

    return formatReport(report);
  }
}

function readMode(value: unknown): HarnessBudgetMode {
  if (value === 'silent' || value === 'light' || value === 'full') {
    return value;
  }
  if (value === undefined || value === null || value === '') {
    return 'light';
  }
  throw new Error(`mode must be one of: silent, light, full.`);
}

function readComponentKind(value: unknown): HarnessComponentKind {
  if (value === 'system_prompt' || value === 'skill') {
    return value;
  }
  throw new Error(`component_kind must be one of: system_prompt, skill.`);
}

function readRequiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${field} is required.`);
  }
  return value.trim();
}

function readOptionalString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readStringArray(value: unknown): string[] {
  if (value === undefined || value === null) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error('must_include and must_not_include must be arrays of strings.');
  }
  return value
    .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
    .map((entry) => entry.trim());
}

interface FormattableReport {
  readonly mode: HarnessBudgetMode;
  readonly verdict: string;
  readonly baseline: { readonly passed: boolean; readonly failures: readonly string[] } | null;
  readonly candidate: { readonly passed: boolean; readonly failures: readonly string[] } | null;
  readonly lessonsReviewed: readonly unknown[];
  readonly lessonStored: { readonly id: string } | null;
  readonly message: string;
}

function formatReport(report: FormattableReport): string {
  const lines = [
    '### Harness Reflection',
    `- **Mode**: \`${report.mode}\``,
    `- **Verdict**: \`${report.verdict}\``,
  ];
  if (report.baseline) {
    lines.push(`- **Baseline**: ${report.baseline.passed ? 'passed' : `failed (${report.baseline.failures.join('; ')})`}`);
  }
  if (report.candidate) {
    lines.push(`- **Candidate**: ${report.candidate.passed ? 'passed' : `failed (${report.candidate.failures.join('; ')})`}`);
  }
  lines.push(`- **Lessons Reviewed**: ${report.lessonsReviewed.length}`);
  if (report.lessonStored) {
    lines.push(`- **Lesson Stored**: \`${report.lessonStored.id}\``);
  }
  lines.push(`- **Summary**: ${report.message}`);
  return lines.join('\n');
}
