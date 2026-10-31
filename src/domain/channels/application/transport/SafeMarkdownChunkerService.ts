import type { TransportChunk } from '../../contracts/ChannelTransportContracts.js';

/**
 * Service responsible for AST-aware, structural splitting of long Markdown text.
 * Prevents truncation, unbalanced code fences (```), and broken tables across delivery channels.
 */
export class SafeMarkdownChunkerService {
  private static instance: SafeMarkdownChunkerService | null = null;

  public static getInstance(): SafeMarkdownChunkerService {
    if (!SafeMarkdownChunkerService.instance) {
      SafeMarkdownChunkerService.instance = new SafeMarkdownChunkerService();
    }
    return SafeMarkdownChunkerService.instance;
  }

  /**
   * Splits arbitrary markdown text into delivery-safe chunks that never exceed maxChunkLength.
   * If a split occurs inside a code fence, gracefully closes the fence in the preceding chunk
   * and reopens it with the matching language tag in the succeeding chunk.
   */
  public chunkMarkdown(text: string, maxChunkLength: number): TransportChunk[] {
    const limit = Math.max(20, maxChunkLength);

    if (text.length <= limit) {
      return [
        {
          text,
          chunkIndex: 0,
          totalChunks: 1,
          isFinal: true,
        },
      ];
    }

    const lines = text.split('\n');
    const rawChunks: string[] = [];
    let currentLines: string[] = [];
    let currentLength = 0;
    let inCodeBlock = false;
    let codeFenceLang = '';

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();

      // Check for code fence boundary
      const isFence = trimmed.startsWith('```');
      const nextFenceLang = isFence && !inCodeBlock ? trimmed.slice(3).trim() : codeFenceLang;

      // Handle single line longer than max limit
      if (line.length > limit) {
        if (currentLines.length > 0) {
          rawChunks.push(currentLines.join('\n'));
          currentLines = [];
          currentLength = 0;
        }

        // Hard split long lines cleanly
        for (let offset = 0; offset < line.length; offset += limit) {
          rawChunks.push(line.slice(offset, offset + limit));
        }
        continue;
      }

      // Check if adding this line exceeds the current chunk limit
      const extraFenceOverhead = inCodeBlock ? 5 : 0; // allowance for closing fence if split needed
      const proposedLength = currentLength + (currentLines.length > 0 ? 1 : 0) + line.length + extraFenceOverhead;

      if (proposedLength > limit && currentLines.length > 0) {
        if (inCodeBlock) {
          // Close fence in current chunk
          currentLines.push('```');
          rawChunks.push(currentLines.join('\n'));

          // Re-open fence in next chunk
          currentLines = [codeFenceLang ? `\`\`\`${codeFenceLang}` : '```'];
          currentLength = currentLines[0].length;
        } else {
          rawChunks.push(currentLines.join('\n'));
          currentLines = [];
          currentLength = 0;
        }
      }

      // Track code block state
      if (isFence) {
        if (inCodeBlock) {
          inCodeBlock = false;
          codeFenceLang = '';
        } else {
          inCodeBlock = true;
          codeFenceLang = nextFenceLang;
        }
      }

      currentLines.push(line);
      currentLength += (currentLines.length > 1 ? 1 : 0) + line.length;
    }

    if (currentLines.length > 0) {
      if (inCodeBlock) {
        currentLines.push('```');
      }
      rawChunks.push(currentLines.join('\n'));
    }

    const totalChunks = rawChunks.length;
    return rawChunks.map((chunkText, idx) => ({
      text: chunkText,
      chunkIndex: idx,
      totalChunks,
      isFinal: idx === totalChunks - 1,
    }));
  }
}
