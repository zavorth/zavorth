import fs from 'node:fs';
import path from 'node:path';
import type { ToolDefinition } from '../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { BaseTool } from '../BaseTool.js';
import { CreateFileTool, isBinaryBuffer, isValidUtf8 } from '../CreateFileTool.js';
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
  public readonly description = 'Creates or overwrites a file inside the active workspace root using the canonical workspace policy.';
  public readonly parameters: ToolDefinition['parameters'];

  constructor(delegate = new CreateFileTool()) {
    super();
    this.parameters = {
      ...delegate.parameters,
      properties: {
        ...(delegate.parameters as { properties?: Record<string, unknown> }).properties,
        filepath: {
          type: 'string',
          description: 'Relative path of the file inside the workspace, for example notes/plan.md or src/app.ts.',
        },
      },
    };
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const filepath = args.filepath as string;
    const content = args.content as string;
    if (!filepath || content === undefined) {
      return JSON.stringify({ error: 'Parameters "filepath" and "content" are required.' });
    }

    const policy = new WorkspaceFsPolicy();
    let fullPath: string;
    let resolvedPolicy: ReturnType<WorkspaceFsPolicy['resolveWorkspaceWritePath']>;
    try {
      resolvedPolicy = policy.resolveWorkspaceWritePath(filepath);
      fullPath = resolvedPolicy.absolutePath;
    } catch (error: unknown) {
      return JSON.stringify({ error: asErrorLike(error).message || 'Workspace write path is not allowed.' });
    }

    const currentSubagentId = executionContextScope.current()?.sessionId || null;
    await ZavorthGitLockTool.checkLock(fullPath, currentSubagentId);

    if (fs.existsSync(fullPath)) {
      const existingStats = fs.statSync(fullPath);
      if (existingStats.isFile() && existingStats.size > 0) {
        const sampleLength = Math.min(existingStats.size, 8192);
        const sampleBuffer = Buffer.alloc(sampleLength);
        const fd = fs.openSync(fullPath, 'r');
        try {
          fs.readSync(fd, sampleBuffer, 0, sampleLength, 0);
        } finally {
          fs.closeSync(fd);
        }
        if (isBinaryBuffer(sampleBuffer)) {
          return JSON.stringify({ error: 'Cannot overwrite a binary file with text content.' });
        }
      }
    }

    const contentBuffer = Buffer.from(content, 'utf8');
    if (!isValidUtf8(contentBuffer)) {
      return JSON.stringify({ error: 'Content contains invalid UTF-8 sequences.' });
    }

    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, 'utf8');
    return JSON.stringify({
      success: true,
      filepath,
      resolvedPath: fullPath,
      bytes: contentBuffer.length,
      policy: {
        access: resolvedPolicy.access,
        scope: resolvedPolicy.scope,
      },
    });
  }
}
