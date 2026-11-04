import type { ToolDefinition } from '../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { BaseTool } from '../BaseTool.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from '../ToolDeclarativeMetadata.js';
import { ListDirectoryTool } from '../ListDirectoryTool.js';

export class WorkspaceListTool extends BaseTool {
  public readonly name = 'workspace.list';
  public readonly description = 'Lists files and directories inside the workspace using the canonical policy.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'filesystem',
      requiredTrustLevel: 'read_only',
      tags: ['workspace', 'directory', 'list'],
      exposure: 'always',
    } satisfies ToolDeclarativeMetadata,
  };
  public readonly parameters: ToolDefinition['parameters'];
  private readonly delegate: ListDirectoryTool;

  constructor(delegate = new ListDirectoryTool()) {
    super();
    this.delegate = delegate;
    this.parameters = delegate.parameters;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    return this.delegate.execute(args);
  }
}
