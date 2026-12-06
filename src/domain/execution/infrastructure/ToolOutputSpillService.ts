import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { countTokens } from '../../../utils/tokenCounter.js';

export const DEFAULT_SPILL_MAX_INLINE_TOKENS = 1800;
export const DEFAULT_SPILL_HEAD_CHARS = 1200;
export const DEFAULT_SPILL_TAIL_CHARS = 800;

export interface ToolOutputSpillRef {
  readonly spilled: boolean;
  readonly inlineContent: string;
  readonly spillFilePath: string | null;
  readonly originalBytes: number;
  readonly originalTokens: number;
  readonly omittedBytes: number;
}

export interface ToolOutputSpillOptions {
  readonly spillDir?: string;
  readonly maxInlineTokens?: number;
  readonly headChars?: number;
  readonly tailChars?: number;
}

/**
 * Spills oversized tool outputs to disk and returns a compact head + tail + SpillRef summary
 * so large stdout/file reads never blow up the LLM context window.
 */
export class ToolOutputSpillService {
  private readonly spillDir: string;
  private readonly maxInlineTokens: number;
  private readonly headChars: number;
  private readonly tailChars: number;

  constructor(options?: ToolOutputSpillOptions) {
    this.spillDir = options?.spillDir ?? path.join(os.tmpdir(), 'zavorth-tool-spills');
    this.maxInlineTokens = Math.max(128, options?.maxInlineTokens ?? DEFAULT_SPILL_MAX_INLINE_TOKENS);
    this.headChars = Math.max(128, options?.headChars ?? DEFAULT_SPILL_HEAD_CHARS);
    this.tailChars = Math.max(128, options?.tailChars ?? DEFAULT_SPILL_TAIL_CHARS);
  }

  public spillIfOversized(toolName: string, content: string): ToolOutputSpillRef {
    const originalBytes = Buffer.byteLength(content, 'utf8');
    // Fast-path: avoid expensive BPE tokenization when byte length guarantees spill or inline fit
    const estimatedTokens =
      originalBytes > this.maxInlineTokens * 6
        ? Math.ceil(originalBytes / 3.5)
        : countTokens(content);
    const originalTokens = estimatedTokens;

    if (originalTokens <= this.maxInlineTokens) {
      return {
        spilled: false,
        inlineContent: content,
        spillFilePath: null,
        originalBytes,
        originalTokens,
        omittedBytes: 0,
      };
    }

    fs.mkdirSync(this.spillDir, { recursive: true });
    const safeTool = toolName.replace(/[^a-z0-9._-]+/gi, '_').slice(0, 48) || 'tool';
    const digest = createHash('sha256').update(content).digest('hex').slice(0, 12);
    const spillFilePath = path.join(this.spillDir, `${safeTool}-${digest}.txt`);
    if (!fs.existsSync(spillFilePath)) {
      fs.writeFileSync(spillFilePath, content, 'utf8');
    }

    const head = content.slice(0, this.headChars);
    const tail = content.slice(Math.max(this.headChars, content.length - this.tailChars));
    const omittedBytes = Math.max(
      0,
      originalBytes - Buffer.byteLength(head, 'utf8') - Buffer.byteLength(tail, 'utf8'),
    );

    const inlineContent = [
      head,
      `\n... [SpillRef: omitted ${omittedBytes} bytes (${originalTokens} total tokens) from ${toolName}; full output saved at ${spillFilePath}] ...\n`,
      tail,
    ].join('');

    return {
      spilled: true,
      inlineContent,
      spillFilePath,
      originalBytes,
      originalTokens,
      omittedBytes,
    };
  }
}
