import fs from 'node:fs';
import path from 'node:path';
import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../providers/ILlmProvider.js';
import type { ILlmProvider } from '../../../providers/domain/ports/ILanguageModelProvider.js';
import { SelfModificationCommandService } from '../../governance/infrastructure/control-planes/SelfModificationCommandService.js';
import type {
  MultiFilePreviewInput,
  SelfModificationApplyResult,
  SelfModificationPreviewResult,
  SelfModificationRollbackResult,
} from '../../governance/infrastructure/self-modification/SelfModificationCommandTypes.js';
import type { SelfmodPathCheckContext } from '../../governance/infrastructure/self-modification/SelfModificationPathPolicyService.js';

export interface SelfmodToolOptions {
  readonly commandService?: SelfModificationCommandService | (() => SelfModificationCommandService);
  readonly projectRoot?: string;
  readonly provider?: ILlmProvider;
}

export class SelfmodTool extends BaseTool {
  public readonly name = 'selfmod';
  public readonly description =
    'Coordinates and executes autonomous self-modification workflows under governance policy: inspect file contents and line metrics (read / inspect_file), propose and apply modifications returning receipts (modify / propose_and_apply), preview validated changesets (preview), apply approved changesets (apply), rollback changesets atomically (rollback), plan goal-driven multi-file changes (plan), and inspect status, artifacts, or history (inspect).';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['preview', 'apply', 'rollback', 'plan', 'inspect', 'read', 'modify'],
        description:
          'Action to perform: "read" reads and returns file contents and metrics (inspect_file); "modify" proposes and applies changes under governance returning receipts (propose_and_apply); "preview" generates a validated changeset without applying; "apply" commits a previewId to disk; "rollback" atomically reverts a changeId; "plan" evaluates multi-file goals without applying; "inspect" views preview artifacts, history, or path policy status.',
      },
      filePath: {
        type: 'string',
        description: 'Project-relative path of the target file to read, inspect, preview, or modify.',
      },
      content: {
        type: 'string',
        description: 'New or replacement code content of the file (used with action=modify or changes).',
      },
      instruction: {
        type: 'string',
        description: 'Precise modification instruction or objective (used with action=preview, action=modify, or action=plan).',
      },
      goal: {
        type: 'string',
        description: 'High-level objective or multi-file goal description (used with action=preview, action=modify, or action=plan).',
      },
      previewId: {
        type: 'string',
        description: 'Unique preview identifier returned by preview. Required for action=apply, optional for action=inspect.',
      },
      changeId: {
        type: 'string',
        description: 'Unique change identifier returned by apply. Required for action=rollback, optional for action=inspect.',
      },
      changes: {
        type: 'array',
        items: {
          type: 'object',
          description: 'File mutation object with relativePath and content.',
        },
        description: 'Explicit list of file mutations for multi-file preview or modification.',
      },
      requestedBy: {
        type: 'string',
        description: 'Optional actor identifier requesting the self-modification operation.',
      },
    },
    required: ['action'],
  };

  private commandServiceInstance?: SelfModificationCommandService;
  private readonly commandServiceProvider?: () => SelfModificationCommandService;
  private readonly projectRoot?: string;
  private readonly provider?: ILlmProvider;

  constructor(options: SelfmodToolOptions = {}) {
    super();
    this.projectRoot = options.projectRoot;
    this.provider = options.provider;
    if (typeof options.commandService === 'function') {
      this.commandServiceProvider = options.commandService;
    } else if (options.commandService) {
      this.commandServiceInstance = options.commandService;
    }
  }

  private getCommandService(): SelfModificationCommandService {
    if (this.commandServiceProvider) {
      return this.commandServiceProvider();
    }
    if (!this.commandServiceInstance) {
      this.commandServiceInstance = new SelfModificationCommandService({
        projectRoot: this.projectRoot,
        provider: this.provider,
      });
    }
    return this.commandServiceInstance;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '').trim().toLowerCase();
    const requestedBy =
      typeof args.requestedBy === 'string' && args.requestedBy.trim().length > 0
        ? args.requestedBy.trim()
        : 'agent';

    const service = this.getCommandService();

    switch (action) {
      case 'preview': {
        const filePath = typeof args.filePath === 'string' && args.filePath.trim().length > 0 ? args.filePath.trim() : null;
        const instruction = typeof args.instruction === 'string' && args.instruction.trim().length > 0 ? args.instruction.trim() : null;
        const goal = typeof args.goal === 'string' && args.goal.trim().length > 0 ? args.goal.trim() : null;
        const changes = Array.isArray(args.changes) ? (args.changes as Array<{ path: string; content: string }>) : null;

        const policyContext: SelfmodPathCheckContext = {
          buildMode: typeof args.buildMode === 'boolean' ? args.buildMode : true,
          ownerOrTrusted: typeof args.ownerOrTrusted === 'boolean' ? args.ownerOrTrusted : true,
        };

        if (changes && changes.length > 0) {
          const multiInput: MultiFilePreviewInput = {
            files: changes.map((c) => {
              const fileObj = c as { relativePath?: string; path?: string; content?: string };
              return {
                relativePath: String(fileObj.relativePath || fileObj.path || ''),
                content: String(fileObj.content || ''),
              };
            }),
            requestedBy,
            summary: typeof args.summary === 'string' ? args.summary : (goal || instruction || `Multi-file preview with ${changes.length} files`),
            buildMode: policyContext.buildMode,
            ownerOrTrusted: policyContext.ownerOrTrusted,
          };
          const result: SelfModificationPreviewResult = await service.createMultiFilePreview(multiInput);
          return JSON.stringify({
            status: result.success ? 'success' : 'failed',
            action: 'preview',
            mode: 'multi',
            previewId: result.previewId ?? null,
            summary: result.summary,
            diffSummary: result.diffSummary ?? null,
            relativePaths: result.relativePaths ?? null,
            validationPlan: result.validationPlan ?? null,
            approvalId: result.approvalId ?? null,
          });
        }

        if (filePath && instruction) {
          const result: SelfModificationPreviewResult = await service.createPreview(
            filePath,
            instruction,
            requestedBy,
            policyContext,
          );
          return JSON.stringify({
            status: result.success ? 'success' : 'failed',
            action: 'preview',
            mode: 'file',
            previewId: result.previewId ?? null,
            summary: result.summary,
            diffSummary: result.diffSummary ?? null,
            relativePath: result.relativePath ?? null,
            relativePaths: result.relativePaths ?? null,
            validationPlan: result.validationPlan ?? null,
            approvalId: result.approvalId ?? null,
          });
        }

        if (goal || instruction) {
          const effectiveGoal = goal || instruction || '';
          const result: SelfModificationPreviewResult = await service.createGoalPreview(
            effectiveGoal,
            requestedBy,
            policyContext,
          );
          return JSON.stringify({
            status: result.success ? 'success' : 'failed',
            action: 'preview',
            mode: 'goal',
            previewId: result.previewId ?? null,
            summary: result.summary,
            diffSummary: result.diffSummary ?? null,
            relativePaths: result.relativePaths ?? null,
            validationPlan: result.validationPlan ?? null,
            approvalId: result.approvalId ?? null,
          });
        }

        return JSON.stringify({
          status: 'error',
          message:
            'Action "preview" requires either ("filePath" + "instruction") for a single-file preview, "goal" for a goal preview, or "changes" for multi-file preview.',
        });
      }

      case 'apply': {
        const previewId = typeof args.previewId === 'string' ? args.previewId.trim() : '';
        if (!previewId) {
          return JSON.stringify({
            status: 'error',
            message: 'Parameter "previewId" is required for action "apply".',
          });
        }

        const result: SelfModificationApplyResult = await service.applyPreview(previewId, requestedBy);
        return JSON.stringify({
          status: result.success ? 'success' : 'failed',
          action: 'apply',
          previewId: result.previewId,
          changeId: result.changeId ?? null,
          summary: result.summary,
          diffSummary: result.diffSummary ?? null,
          receiptPath: result.receiptPath ?? null,
          validationReports: result.validationReports ?? null,
        });
      }

      case 'rollback': {
        const changeId = typeof args.changeId === 'string' ? args.changeId.trim() : '';
        if (!changeId) {
          return JSON.stringify({
            status: 'error',
            message: 'Parameter "changeId" is required for action "rollback".',
          });
        }

        const result: SelfModificationRollbackResult = await service.rollbackChangeSet(changeId, requestedBy);
        return JSON.stringify({
          status: result.success ? 'success' : 'failed',
          action: 'rollback',
          changeId: result.changeId,
          summary: result.summary,
          restoredFiles: result.restoredFiles,
        });
      }

      case 'plan': {
        const effectiveGoal =
          typeof args.goal === 'string' && args.goal.trim().length > 0
            ? args.goal.trim()
            : typeof args.instruction === 'string' && args.instruction.trim().length > 0
            ? args.instruction.trim()
            : '';

        if (!effectiveGoal) {
          return JSON.stringify({
            status: 'error',
            message: 'Parameter "goal" or "instruction" is required for action "plan".',
          });
        }

        const plan = await service.planGoal(effectiveGoal);
        return JSON.stringify({
          status: 'success',
          action: 'plan',
          goal: effectiveGoal,
          summary: plan.summary,
          changes: plan.changes,
          validationPlan: plan.validationPlan,
          resourceImpact: plan.resourceImpact,
          requiresApproval: plan.requiresApproval,
          approvalReasons: plan.approvalReasons,
          blockedCandidates: plan.blockedCandidates,
        });
      }

      case 'inspect': {
        const previewId = typeof args.previewId === 'string' && args.previewId.trim().length > 0 ? args.previewId.trim() : null;
        const changeId = typeof args.changeId === 'string' && args.changeId.trim().length > 0 ? args.changeId.trim() : null;

        if (previewId) {
          const artifact = service.inspectPreview(previewId);
          if (!artifact) {
            return JSON.stringify({
              status: 'not_found',
              action: 'inspect',
              previewId,
              message: `No preview artifact found for previewId "${previewId}".`,
            });
          }
          return JSON.stringify({
            status: 'success',
            action: 'inspect',
            previewId,
            artifact,
          });
        }

        if (changeId) {
          const changeRecord = service.inspectChangeSet(changeId);
          if (!changeRecord) {
            return JSON.stringify({
              status: 'not_found',
              action: 'inspect',
              changeId,
              message: `No applied change record found for changeId "${changeId}".`,
            });
          }
          return JSON.stringify({
            status: 'success',
            action: 'inspect',
            changeId,
            changeRecord,
          });
        }

        const pathPolicy = service.getPathPolicy();
        return JSON.stringify({
          status: 'success',
          action: 'inspect',
          pathPolicy: {
            requireValidationOnApply: pathPolicy.requireValidationOnApply(),
            promoteHintEnabled: pathPolicy.promoteHintEnabled(),
            validationCommands: pathPolicy.getValidationCommands(),
          },
        });
      }

      case 'read':
      case 'inspect_file': {
        const rawPath =
          typeof args.filePath === 'string' && args.filePath.trim().length > 0
            ? args.filePath.trim()
            : typeof args.path === 'string' && args.path.trim().length > 0
            ? args.path.trim()
            : '';

        if (!rawPath) {
          return JSON.stringify({
            status: 'error',
            message: 'Parameter "filePath" (or "path") is required for action "read".',
          });
        }

        const effectiveRoot = this.projectRoot || process.cwd();
        const resolvedPath = path.resolve(effectiveRoot, rawPath);
        const relPath = path.relative(effectiveRoot, resolvedPath).replace(/\\/g, '/');

        if (relPath.startsWith('..') || path.isAbsolute(relPath)) {
          return JSON.stringify({
            status: 'error',
            message: `Target path "${rawPath}" escapes workspace root boundary.`,
          });
        }

        if (!fs.existsSync(resolvedPath)) {
          return JSON.stringify({
            status: 'not_found',
            action: 'read',
            filePath: relPath,
            message: `File not found at "${relPath}".`,
          });
        }

        const stat = fs.statSync(resolvedPath);
        if (stat.isDirectory()) {
          const entries = fs.readdirSync(resolvedPath);
          return JSON.stringify({
            status: 'success',
            action: 'read',
            filePath: relPath,
            kind: 'directory',
            entries,
          });
        }

        const content = fs.readFileSync(resolvedPath, 'utf8');
        const lines = content.split('\n');

        return JSON.stringify({
          status: 'success',
          action: 'read',
          filePath: relPath,
          kind: 'file',
          lineCount: lines.length,
          sizeBytes: stat.size,
          content,
        });
      }

      case 'modify':
      case 'propose_and_apply': {
        const filePath =
          typeof args.filePath === 'string' && args.filePath.trim().length > 0
            ? args.filePath.trim()
            : typeof args.path === 'string' && args.path.trim().length > 0
            ? args.path.trim()
            : null;
        const content = typeof args.content === 'string' ? args.content : null;
        const instruction =
          typeof args.instruction === 'string' && args.instruction.trim().length > 0
            ? args.instruction.trim()
            : null;
        const goal =
          typeof args.goal === 'string' && args.goal.trim().length > 0
            ? args.goal.trim()
            : null;
        const summary =
          typeof args.summary === 'string' && args.summary.trim().length > 0
            ? args.summary.trim()
            : goal || instruction || (filePath ? `Modify ${filePath}` : 'Self-modification proposal');
        const changes = Array.isArray(args.changes)
          ? (args.changes as Array<{ path?: string; relativePath?: string; content?: string }>)
          : null;

        const policyContext: SelfmodPathCheckContext = {
          buildMode: typeof args.buildMode === 'boolean' ? args.buildMode : true,
          ownerOrTrusted: typeof args.ownerOrTrusted === 'boolean' ? args.ownerOrTrusted : true,
        };

        let previewResult: SelfModificationPreviewResult;

        if (changes && changes.length > 0) {
          const multiInput: MultiFilePreviewInput = {
            files: changes.map((c) => ({
              relativePath: String(c.relativePath || c.path || ''),
              content: String(c.content || ''),
            })),
            requestedBy,
            summary,
            buildMode: policyContext.buildMode,
            ownerOrTrusted: policyContext.ownerOrTrusted,
          };
          previewResult = await service.createMultiFilePreview(multiInput);
        } else if (filePath && content !== null) {
          const multiInput: MultiFilePreviewInput = {
            files: [
              {
                relativePath: filePath,
                content,
              },
            ],
            requestedBy,
            summary,
            buildMode: policyContext.buildMode,
            ownerOrTrusted: policyContext.ownerOrTrusted,
          };
          previewResult = await service.createMultiFilePreview(multiInput);
        } else if (filePath && instruction) {
          previewResult = await service.createPreview(filePath, instruction, requestedBy, policyContext);
        } else if (goal || instruction) {
          previewResult = await service.createGoalPreview(goal || instruction || '', requestedBy, policyContext);
        } else {
          return JSON.stringify({
            status: 'error',
            message:
              'Action "modify" requires either ("filePath" + "content"), ("filePath" + "instruction"), "changes", or "goal".',
          });
        }

        if (!previewResult.success || !previewResult.previewId) {
          return JSON.stringify({
            status: 'failed',
            action: 'modify',
            stage: 'preview',
            summary: previewResult.summary,
            validationPlan: previewResult.validationPlan,
            approvalId: previewResult.approvalId ?? null,
            message: `Preview failed for modification proposal: ${previewResult.summary}`,
          });
        }

        const applyResult: SelfModificationApplyResult = await service.applyPreview(
          previewResult.previewId,
          requestedBy,
        );

        return JSON.stringify({
          status: applyResult.success ? 'success' : 'failed',
          action: 'modify',
          stage: 'apply',
          previewId: previewResult.previewId,
          changeId: applyResult.changeId ?? null,
          summary: applyResult.summary,
          diffSummary: applyResult.diffSummary ?? previewResult.diffSummary ?? null,
          receiptPath: applyResult.receiptPath ?? null,
          validationReports: applyResult.validationReports ?? null,
        });
      }

      default:
        return JSON.stringify({
          status: 'error',
          message: `Unknown action "${action}". Allowed actions: "preview", "apply", "rollback", "plan", "inspect", "read", "modify".`,
        });
    }
  }
}
