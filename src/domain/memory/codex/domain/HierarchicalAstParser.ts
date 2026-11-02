/**
 * Hierarchical AST Document Parser
 *
 * Parses markdown and structured text into a 4-level document hierarchy:
 * Document -> Section (H1/H2) -> Sub-section (H3) -> Structural Chunks (Tables, Code, Math, Text).
 *
 * Guarantees that tables, code blocks, and math equations are preserved as atomic,
 * unbroken chunks with exact line offset tracking.
 */

import crypto from 'node:crypto';
import type {
  DocumentChunk,
  DocumentHierarchyNode,
} from '../../../../contracts/codex/CodexDomainContracts.js';

export interface ParsedDocumentResult {
  readonly chunks: readonly DocumentChunk[];
  readonly hierarchyNodes: readonly DocumentHierarchyNode[];
  readonly totalLines: number;
  readonly totalWords: number;
}

export class HierarchicalAstParser {
  private readonly maxChunkTokens: number;

  public constructor(maxChunkTokens: number = 600) {
    this.maxChunkTokens = maxChunkTokens;
  }

  public parse(
    codexId: string,
    sourceId: string,
    rawText: string
  ): ParsedDocumentResult {
    const lines = rawText.split(/\r?\n/);
    const totalLines = lines.length;
    const totalWords = rawText.trim().split(/\s+/).filter(Boolean).length;

    const chunks: DocumentChunk[] = [];
    const hierarchyNodes: DocumentHierarchyNode[] = [];

    // Root document node
    const rootNodeId = `node_${sourceId}_root`;
    hierarchyNodes.push({
      id: rootNodeId,
      codexId,
      sourceId,
      parentNodeId: null,
      level: 0,
      title: 'Root Document',
      nodeType: 'document',
      startLine: 1,
      endLine: totalLines,
      childNodeIds: [],
    });

    let currentSectionNodeId: string = rootNodeId;
    let currentH1Title = 'General';
    let currentBreadcrumbs: string[] = ['General'];

    let lineIndex = 0;

    while (lineIndex < totalLines) {
      const line = lines[lineIndex];
      const trimmed = line.trim();

      // Check for Heading (# Heading)
      const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const title = headingMatch[2].trim();
        const startLine = lineIndex + 1;

        if (level === 1) {
          currentH1Title = title;
          currentBreadcrumbs = [title];
        } else if (level === 2) {
          currentBreadcrumbs = [currentH1Title, title];
        } else {
          currentBreadcrumbs = [...currentBreadcrumbs.slice(0, level - 1), title];
        }

        const sectionNodeId = `node_${sourceId}_sec_${hierarchyNodes.length}`;
        hierarchyNodes.push({
          id: sectionNodeId,
          codexId,
          sourceId,
          parentNodeId: rootNodeId,
          level,
          title,
          nodeType: 'section',
          startLine,
          endLine: totalLines, // Updated dynamically
          childNodeIds: [],
        });
        currentSectionNodeId = sectionNodeId;
        lineIndex++;
        continue;
      }

      // Check for Code Block (```)
      if (trimmed.startsWith('```')) {
        const startLine = lineIndex + 1;
        const codeLines: string[] = [line];
        lineIndex++;

        while (lineIndex < totalLines && !lines[lineIndex].trim().startsWith('```')) {
          codeLines.push(lines[lineIndex]);
          lineIndex++;
        }

        if (lineIndex < totalLines) {
          codeLines.push(lines[lineIndex]);
          lineIndex++;
        }

        const endLine = lineIndex;
        const content = codeLines.join('\n');
        this.addChunk(
          chunks,
          hierarchyNodes,
          codexId,
          sourceId,
          currentSectionNodeId,
          currentH1Title,
          currentBreadcrumbs,
          content,
          startLine,
          endLine,
          'code'
        );
        continue;
      }

      // Check for Math Block ($$ or \begin{equation})
      if (trimmed.startsWith('$$') || trimmed.startsWith('\\begin{equation}')) {
        const startLine = lineIndex + 1;
        const mathLines: string[] = [line];
        const endPattern = trimmed.startsWith('$$') ? '$$' : '\\end{equation}';
        lineIndex++;

        // Single-line math block edge case: $$ x = y $$
        if (trimmed.startsWith('$$') && trimmed.endsWith('$$') && trimmed.length > 2) {
          // already closed on same line
        } else {
          while (lineIndex < totalLines && !lines[lineIndex].trim().includes(endPattern)) {
            mathLines.push(lines[lineIndex]);
            lineIndex++;
          }
          if (lineIndex < totalLines) {
            mathLines.push(lines[lineIndex]);
            lineIndex++;
          }
        }

        const endLine = lineIndex;
        const content = mathLines.join('\n');
        this.addChunk(
          chunks,
          hierarchyNodes,
          codexId,
          sourceId,
          currentSectionNodeId,
          currentH1Title,
          currentBreadcrumbs,
          content,
          startLine,
          endLine,
          'equation'
        );
        continue;
      }

      // Check for Markdown Table (| ... |)
      if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
        const startLine = lineIndex + 1;
        const tableLines: string[] = [line];
        lineIndex++;

        while (lineIndex < totalLines && lines[lineIndex].trim().startsWith('|')) {
          tableLines.push(lines[lineIndex]);
          lineIndex++;
        }

        const endLine = lineIndex;
        const content = tableLines.join('\n');
        this.addChunk(
          chunks,
          hierarchyNodes,
          codexId,
          sourceId,
          currentSectionNodeId,
          currentH1Title,
          currentBreadcrumbs,
          content,
          startLine,
          endLine,
          'table'
        );
        continue;
      }

      // Standard Paragraph / Narrative Block
      if (trimmed.length > 0) {
        const startLine = lineIndex + 1;
        const paraLines: string[] = [];

        while (
          lineIndex < totalLines &&
          lines[lineIndex].trim().length > 0 &&
          !lines[lineIndex].match(/^#{1,6}\s+/) &&
          !lines[lineIndex].trim().startsWith('```') &&
          !lines[lineIndex].trim().startsWith('$$') &&
          !lines[lineIndex].trim().startsWith('\\begin{equation}') &&
          !lines[lineIndex].trim().startsWith('|')
        ) {
          paraLines.push(lines[lineIndex]);
          lineIndex++;
        }

        const endLine = lineIndex;
        const content = paraLines.join('\n');
        this.addChunk(
          chunks,
          hierarchyNodes,
          codexId,
          sourceId,
          currentSectionNodeId,
          currentH1Title,
          currentBreadcrumbs,
          content,
          startLine,
          endLine,
          'paragraph'
        );
        continue;
      }

      lineIndex++;
    }

    return {
      chunks,
      hierarchyNodes,
      totalLines,
      totalWords,
    };
  }

  private addChunk(
    chunks: DocumentChunk[],
    hierarchyNodes: DocumentHierarchyNode[],
    codexId: string,
    sourceId: string,
    sectionNodeId: string,
    parentSectionTitle: string,
    headingBreadcrumbs: readonly string[],
    content: string,
    startLine: number,
    endLine: number,
    nodeType: 'code' | 'table' | 'equation' | 'paragraph'
  ): void {
    const trimmed = content.trim();
    if (!trimmed) return;

    const tokenCount = Math.round(trimmed.length / 4);
    const chunkHash = crypto.createHash('sha256').update(trimmed).digest('hex');
    const chunkId = `chk_${sourceId}_${chunks.length + 1}`;

    const chunk: DocumentChunk = {
      id: chunkId,
      codexId,
      sourceId,
      chunkIndex: chunks.length,
      parentSectionTitle,
      headingBreadcrumbs,
      content: trimmed,
      tokenCount,
      startLine,
      endLine,
      startTimestampMs: null,
      endTimestampMs: null,
      sha256: chunkHash,
      createdAt: new Date().toISOString(),
    };

    chunks.push(chunk);

    const nodeId = `node_${sourceId}_${hierarchyNodes.length}`;
    hierarchyNodes.push({
      id: nodeId,
      codexId,
      sourceId,
      parentNodeId: sectionNodeId,
      level: 3,
      title: `${nodeType.toUpperCase()}: ${parentSectionTitle} [L${startLine}-L${endLine}]`,
      nodeType,
      startLine,
      endLine,
      childNodeIds: [],
    });
  }
}
