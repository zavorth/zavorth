import fs from 'node:fs';
import path from 'node:path';
import { BaseTool } from '../BaseTool.js';
import { WorkspaceFsPolicy } from './WorkspaceFsPolicy.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from '../ToolDeclarativeMetadata.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export class WorkspaceMoveTool extends BaseTool {
  public readonly name = 'workspace.move';
  public readonly description = 'Moves or renames a file or directory inside the active workspace. Destination directories are created when missing; existing destinations are refused unless overwrite is true.';
  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'filesystem',
      requiredTrustLevel: 'workspace_write',
      tags: ['file', 'move'],
      exposure: 'on-demand',
    } satisfies ToolDeclarativeMetadata,
  };
  public readonly parameters = {
    type: 'object' as const,
    properties: {
      source: { type: 'string', description: 'Current path of the file or directory, relative to the workspace or absolute inside it.' },
      destination: { type: 'string', description: 'New path of the file or directory, relative to the workspace or absolute inside it.' },
      overwrite: { type: 'boolean', description: 'Allow replacing an existing destination. Defaults to false.' },
    },
    required: ['source', 'destination'],
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    const source = String(args.source || args.path || args.from || '').trim();
    const destination = String(args.destination || args.to || args.target || '').trim();
    if (!source || !destination) {
      return JSON.stringify({ error: 'Parameters "source" and "destination" are required.' });
    }
    try {
      const resolved = new WorkspaceFsPolicy().resolveMovePaths(source, destination);
      if (!fs.existsSync(resolved.sourcePath)) {
        return JSON.stringify({ error: `Source does not exist: ${resolved.sourcePath}` });
      }
      if (resolved.sourcePath === resolved.destinationPath) {
        return JSON.stringify({ success: true, moved: false, message: 'Source and destination are the same path.' });
      }
      if (fs.existsSync(resolved.destinationPath) && args.overwrite !== true) {
        return JSON.stringify({ error: `Destination already exists: ${resolved.destinationPath}. Pass overwrite:true to replace it.` });
      }
      fs.mkdirSync(path.dirname(resolved.destinationPath), { recursive: true });
      try {
        fs.renameSync(resolved.sourcePath, resolved.destinationPath);
      } catch (error: unknown) {
        const err = asErrorLike(error);
        if ((err as NodeJS.ErrnoException).code !== 'EXDEV') throw error;
        fs.cpSync(resolved.sourcePath, resolved.destinationPath, { recursive: true });
        fs.rmSync(resolved.sourcePath, { recursive: true, force: true });
      }
      return JSON.stringify({
        success: true,
        moved: true,
        from: resolved.sourcePath,
        to: resolved.destinationPath,
      });
    } catch (error: unknown) {
      logger.warn('[WorkspaceMove] move failed', error);
      return JSON.stringify({ error: error instanceof Error ? error.message : String(error) });
    }
  }
}
