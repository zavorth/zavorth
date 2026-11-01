import type {
  CanonicalDocumentCodeBlock,
  CanonicalDocumentDefinition,
  CanonicalDocumentSection,
  CanonicalDocumentTable,
  CanonicalSheet,
  CanonicalSlide,
} from '../../contracts/UniversalDocumentContracts.js';

/**
 * Pure AST-like Markdown-to-Canonical parser.
 * Converts raw Markdown text into structured canonical document definitions
 * with zero third-party dependencies.
 */
export class MarkdownToCanonicalParser {
  public static parse(rawMarkdown: string, defaultTitle = 'Untitled Document'): CanonicalDocumentDefinition {
    const lines = rawMarkdown.replace(/\r\n/g, '\n').split('\n');
    let title = defaultTitle;
    const sections: CanonicalDocumentSection[] = [];
    const slides: CanonicalSlide[] = [];
    const sheets: CanonicalSheet[] = [];

    let currentSection: {
      heading?: string;
      level?: number;
      paragraphs: string[];
      bulletPoints: string[];
      codeBlocks: CanonicalDocumentCodeBlock[];
      tables: CanonicalDocumentTable[];
    } = {
      paragraphs: [],
      bulletPoints: [],
      codeBlocks: [],
      tables: [],
    };

    let inCodeBlock = false;
    let codeLanguage: string | undefined;
    const codeLines: string[] = [];

    let inTable = false;
    const tableHeaderLines: string[] = [];
    const tableRowLines: string[] = [];

    const flushTable = (): void => {
      if (!inTable || tableHeaderLines.length === 0) {
        inTable = false;
        tableHeaderLines.length = 0;
        tableRowLines.length = 0;
        return;
      }

      const headers = parseTableLine(tableHeaderLines[0]);
      const rows: string[][] = [];
      for (const rowLine of tableRowLines) {
        const parsedRow = parseTableLine(rowLine);
        if (parsedRow.length > 0) {
          rows.push(parsedRow);
        }
      }

      if (headers.length > 0) {
        const table: CanonicalDocumentTable = { headers, rows };
        currentSection.tables.push(table);

        // Also expose as a sheet
        sheets.push({
          name: currentSection.heading || `Table ${sheets.length + 1}`,
          headers,
          rows: rows as (string | number | boolean | null)[][],
        });
      }

      inTable = false;
      tableHeaderLines.length = 0;
      tableRowLines.length = 0;
    };

    const flushCurrentSection = (): void => {
      flushTable();
      if (
        currentSection.heading ||
        currentSection.paragraphs.length > 0 ||
        currentSection.bulletPoints.length > 0 ||
        currentSection.codeBlocks.length > 0 ||
        currentSection.tables.length > 0
      ) {
        sections.push({
          heading: currentSection.heading,
          level: currentSection.level,
          paragraphs: [...currentSection.paragraphs],
          bulletPoints: [...currentSection.bulletPoints],
          codeBlocks: [...currentSection.codeBlocks],
          tables: [...currentSection.tables],
        });

        // Also build a slide out of this section
        slides.push({
          title: currentSection.heading || title,
          subtitle: currentSection.paragraphs[0],
          bulletPoints: currentSection.bulletPoints.length > 0 ? [...currentSection.bulletPoints] : currentSection.paragraphs.slice(1),
          table: currentSection.tables[0],
        });
      }

      currentSection = {
        paragraphs: [],
        bulletPoints: [],
        codeBlocks: [],
        tables: [],
      };
    };

    let titleCaptured = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();

      // Code blocks
      if (trimmed.startsWith('```')) {
        if (inCodeBlock) {
          currentSection.codeBlocks.push({
            language: codeLanguage,
            code: codeLines.join('\n'),
          });
          codeLines.length = 0;
          inCodeBlock = false;
          codeLanguage = undefined;
        } else {
          flushTable();
          inCodeBlock = true;
          codeLanguage = trimmed.slice(3).trim() || undefined;
        }
        continue;
      }

      if (inCodeBlock) {
        codeLines.push(line);
        continue;
      }

      // Markdown Tables
      if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
        if (!inTable) {
          inTable = true;
          tableHeaderLines.push(trimmed);
        } else if (isTableSeparatorLine(trimmed)) {
          // Skip divider row (e.g. |---|---|)
        } else {
          tableRowLines.push(trimmed);
        }
        continue;
      } else if (inTable) {
        flushTable();
      }

      // Empty line
      if (trimmed === '') {
        continue;
      }

      // H1 Header (Main Title if first, or section)
      if (trimmed.startsWith('# ')) {
        const headingText = trimmed.slice(2).trim();
        if (!titleCaptured) {
          title = headingText;
          titleCaptured = true;
        } else {
          flushCurrentSection();
          currentSection.heading = headingText;
          currentSection.level = 1;
        }
        continue;
      }

      // H2..H6 Headings
      const headingMatch = trimmed.match(/^(#{2,6})\s+(.*)$/);
      if (headingMatch) {
        flushCurrentSection();
        currentSection.heading = headingMatch[2].trim();
        currentSection.level = headingMatch[1].length;
        continue;
      }

      // Bullet points (- or * or numbered 1.)
      const bulletMatch = trimmed.match(/^([-*]|\d+\.)\s+(.*)$/);
      if (bulletMatch) {
        currentSection.bulletPoints.push(bulletMatch[2].trim());
        continue;
      }

      // Ordinary paragraph
      currentSection.paragraphs.push(trimmed);
    }

    if (inCodeBlock && codeLines.length > 0) {
      currentSection.codeBlocks.push({
        language: codeLanguage,
        code: codeLines.join('\n'),
      });
    }

    flushCurrentSection();

    return {
      title,
      rawMarkdown,
      sections,
      slides: slides.length > 0 ? slides : undefined,
      sheets: sheets.length > 0 ? sheets : undefined,
    };
  }
}

function parseTableLine(line: string): string[] {
  const parts = line.split('|').map((part) => part.trim());
  // Remove leading and trailing empty elements caused by outer pipes
  if (parts.length > 0 && parts[0] === '') parts.shift();
  if (parts.length > 0 && parts[parts.length - 1] === '') parts.pop();
  return parts;
}

function isTableSeparatorLine(line: string): boolean {
  const cells = parseTableLine(line);
  return cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell));
}
