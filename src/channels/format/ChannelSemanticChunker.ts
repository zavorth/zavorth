/**
 * ChannelSemanticChunker — Splits long text respecting Markdown boundaries and code blocks.
 *
 * Prevents naive truncation that cuts code blocks, lists, or sentences in the middle.
 * When a code fence spans across chunk boundaries, it automatically closes the fence
 * in the outgoing chunk and reopens it with the same language identifier in the next chunk.
 */

export interface SemanticChunkOptions {
  /** Maximum length of each chunk in characters. Defaults to 4000. */
  maxChunkLength?: number;
}

export function splitIntoSemanticChunks(text: string, options: SemanticChunkOptions = {}): string[] {
  const maxLen = Math.max(20, options.maxChunkLength ?? 4000);
  const normalized = String(text || '').trim();

  if (!normalized || normalized.length <= maxLen) {
    return [normalized];
  }

  const chunks: string[] = [];
  const lines = normalized.split(/\r?\n/);

  let currentChunk = '';
  let activeCodeFence: { lang: string } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isCodeFence = line.trimStart().startsWith('```');

    // Predict if adding this line would exceed maxLen
    // If inside code fence and we need to break, we need room for closing fence '```\n'
    const projectedChunk = currentChunk ? `${currentChunk}\n${line}` : line;
    const requiredExtraForClosing = activeCodeFence ? 4 : 0;

    if (projectedChunk.length + requiredExtraForClosing > maxLen && currentChunk.trim().length > 0) {
      if (activeCodeFence) {
        // Close fence in current chunk
        chunks.push(`${currentChunk.trimEnd()}\n\`\`\``);
        // Re-open fence in next chunk
        currentChunk = `\`\`\`${activeCodeFence.lang}\n${line}`;
      } else {
        chunks.push(currentChunk.trimEnd());
        currentChunk = line;
      }
    } else {
      currentChunk = projectedChunk;
    }

    // Toggle active code fence state
    if (isCodeFence) {
      if (activeCodeFence) {
        activeCodeFence = null;
      } else {
        const lang = line.trimStart().slice(3).trim();
        activeCodeFence = { lang };
      }
    }
  }

  if (currentChunk.trim()) {
    chunks.push(currentChunk.trimEnd());
  }

  // Fallback check: if any single line exceeded maxLen, split it along sentence or word boundaries
  const refinedChunks: string[] = [];
  for (const chunk of chunks) {
    if (chunk.length <= maxLen) {
      refinedChunks.push(chunk);
    } else {
      refinedChunks.push(...hardSplitOversizedChunk(chunk, maxLen));
    }
  }

  return refinedChunks;
}

function hardSplitOversizedChunk(chunk: string, maxLen: number): string[] {
  const results: string[] = [];
  let remaining = chunk;

  while (remaining.length > maxLen) {
    // Try splitting at paragraph
    let splitIdx = remaining.lastIndexOf('\n\n', maxLen);
    if (splitIdx < maxLen * 0.4) {
      // Try splitting at single newline
      splitIdx = remaining.lastIndexOf('\n', maxLen);
    }
    if (splitIdx < maxLen * 0.4) {
      // Try splitting at sentence end
      splitIdx = remaining.lastIndexOf('. ', maxLen);
      if (splitIdx !== -1) splitIdx += 1; // include period
    }
    if (splitIdx < maxLen * 0.4) {
      // Try splitting at whitespace
      splitIdx = remaining.lastIndexOf(' ', maxLen);
    }
    if (splitIdx <= 0) {
      // Unbroken token: hard split
      splitIdx = maxLen;
    }

    results.push(remaining.slice(0, splitIdx).trimEnd());
    remaining = remaining.slice(splitIdx).trimStart();
  }

  if (remaining.length > 0) {
    results.push(remaining);
  }

  return results;
}
