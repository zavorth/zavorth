import type { ToolDefinition } from '../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { BaseTool } from '../BaseTool.js';
import { CreateFileTool } from '../CreateFileTool.js';
import { executionContextScope } from '../../../execution/infrastructure/context/ExecutionContextScope.js';
import { ZavorthGitLockTool } from '../ZavorthGitLockTool.js';
import { WorkspaceFsPolicy } from './WorkspaceFsPolicy.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from '../ToolDeclarativeMetadata.js';

export class WorkspaceWriteTool extends BaseTool {
  public readonly name = 'workspace.write';
  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'filesystem',
      requiredTrustLevel: 'workspace_write',
      tags: ['file', 'write'],
      exposure: 'on-demand',
    } satisfies ToolDeclarativeMetadata,
  };
  public readonly description = 'Creates a file inside the workspace write scope using the canonical policy.';
  public readonly parameters: ToolDefinition['parameters'];
  private readonly delegate: CreateFileTool;

  constructor(delegate = new CreateFileTool()) {
    super();
    this.delegate = delegate;
    this.parameters = delegate.parameters;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const filepath = args.filepath as string;
    if (filepath) {
      const currentSubagentId = executionContextScope.current()?.sessionId || null;
      try {
        const policy = new WorkspaceFsPolicy();
        const fullPath = policy.resolveWritePath(filepath).absolutePath;
        await ZavorthGitLockTool.checkLock(fullPath, currentSubagentId);
      } catch (error: unknown) {
        const err = asErrorLike(error);
        if (err.message && err.message.includes('locked by another subagent')) {
          throw error;
        }
      }
    }
    return this.delegate.execute(args);
  }
}
