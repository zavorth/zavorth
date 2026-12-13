import fs from 'fs';
import path from 'path';
import { BaseTool } from './BaseTool.js';
import { WorkspaceFsPolicy } from './workspace/WorkspaceFsPolicy.js';
import { logger } from '../../../logger.js';
import { executionContextScope } from '../../execution/infrastructure/context/ExecutionContextScope.js';
import { ZavorthGitLockTool } from './ZavorthGitLockTool.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';

export function isValidUtf8(buffer: Buffer): boolean {
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    decoder.decode(buffer);
    return true;
  } catch {
    return false;
  }
}

export function isBinaryBuffer(buffer: Buffer): boolean {
  const checkLength = Math.min(buffer.length, 8192);
  let nonPrintable = 0;
  for (let i = 0; i < checkLength; i++) {
    const byte = buffer[i]!;
    if (byte === 0) return true; // Null byte indicates binary
    if (byte < 7 || (byte > 14 && byte < 32)) {
      nonPrintable++;
    }
  }
  return checkLength > 0 && nonPrintable / checkLength > 0.3;
}

/**
 * Creates files on the local filesystem inside safe directories with UTF-8 byte integrity validation.
 */
export class CreateFileTool extends BaseTool {
  readonly name = 'create_file';
  readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'filesystem',
      requiredTrustLevel: 'workspace_write',
      tags: ['file', 'write'],
      exposure: 'on-demand',
    } satisfies ToolDeclarativeMetadata,
  };
  readonly description =
    'Creates a file on the local filesystem with the specified content. Use it to generate documents, specs, code, or any text file.';
  readonly parameters = {
    type: 'object' as const,
    properties: {
      filepath: {
        type: 'string',
        description: 'Relative path of the file to create, for example output/my-document.md.',
      },
      content: {
        type: 'string',
        description: 'Content of the file to create.',
      },
    },
    required: ['filepath', 'content'],
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    const filepath = args.filepath as string;
    const content = args.content as string;

    if (!filepath || content === undefined) {
      return JSON.stringify({ error: 'Parameters "filepath" and "content" are required.' });
    }

    const policy = new WorkspaceFsPolicy();
    let fullPath: string;
    let resolvedPolicy: ReturnType<WorkspaceFsPolicy['resolveWritePath']>;

    try {
      resolvedPolicy = policy.resolveWritePath(filepath);
      fullPath = resolvedPolicy.absolutePath;
    } catch (error: unknown) {
      logger.warn('[Create File] serialization failed', error);
      return JSON.stringify({ error: 'For security, files can only be created inside the output/ folder.' });
    }

    try {
      const currentSubagentId = executionContextScope.current()?.sessionId || null;
      await ZavorthGitLockTool.checkLock(fullPath, currentSubagentId);

      // 1. If target file already exists, verify it is not binary before overwriting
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
            return JSON.stringify({
              error: `Cannot overwrite binary file '${filepath}' with text content. Operation rejected for data safety.`,
            });
          }
        }
      }

      // 2. Validate input content buffer UTF-8 integrity
      const contentBuffer = Buffer.from(content, 'utf-8');
      if (!isValidUtf8(contentBuffer)) {
        return JSON.stringify({
          error: 'Content contains invalid UTF-8 byte sequences. File creation rejected to prevent disk corruption.',
        });
      }

      const dir = path.dirname(fullPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      fs.writeFileSync(fullPath, contentBuffer);

      // 3. Post-write integrity validation
      const writtenBuffer = fs.readFileSync(fullPath);
      if (writtenBuffer.length !== contentBuffer.length || !isValidUtf8(writtenBuffer)) {
        return JSON.stringify({
          error: `Post-write byte integrity verification failed for '${filepath}'. File may be truncated or corrupted.`,
        });
      }

      return JSON.stringify({
        success: true,
        message: `File created successfully: ${filepath}`,
        path: fullPath,
        size: `${contentBuffer.length} bytes`,
        policy: {
          access: resolvedPolicy.access,
          scope: resolvedPolicy.scope,
        },
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[Create File] filesystem operation failed', error);
      const errorMessage = error instanceof Error ? err.message : String(error);
      return JSON.stringify({ error: `Failed to create file: ${errorMessage}` });
    }
  }
}
