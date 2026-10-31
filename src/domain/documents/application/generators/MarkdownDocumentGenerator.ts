import type {
  CanonicalDocumentDefinition,
  DocumentFormat,
  DocumentGeneratorOptions,
  GeneratedDocumentResult,
  IDocumentFormatGenerator,
} from '../../contracts/UniversalDocumentContracts.js';

export class MarkdownDocumentGenerator implements IDocumentFormatGenerator {
  public readonly supportedFormats: readonly DocumentFormat[] = ['markdown', 'md', 'html', 'json'];

  public async generate(
    document: CanonicalDocumentDefinition,
    format: DocumentFormat,
    _options?: DocumentGeneratorOptions,
  ): Promise<GeneratedDocumentResult> {
    const timestamp = new Date().toISOString();
    const cleanTitle = document.title || 'Untitled Document';
    const sanitizedFileName = cleanTitle.toLowerCase().replace(/[^a-z0-9_-]+/g, '_');

    if (format === 'json') {
      const jsonContent = JSON.stringify(document, null, 2);
      const buffer = Buffer.from(jsonContent, 'utf-8');
      return {
        format: 'json',
        fileName: `${sanitizedFileName}.json`,
        mimeType: 'application/json',
        buffer,
        byteLength: buffer.length,
        metadata: {
          sectionCount: document.sections?.length ?? 0,
          generatedAt: timestamp,
        },
      };
    }

    if (format === 'html') {
      const html = this.renderHtml(document);
      const buffer = Buffer.from(html, 'utf-8');
      return {
        format: 'html',
        fileName: `${sanitizedFileName}.html`,
        mimeType: 'text/html',
        buffer,
        byteLength: buffer.length,
        metadata: {
          sectionCount: document.sections?.length ?? 0,
          generatedAt: timestamp,
        },
      };
    }

    // Markdown
    const markdown = this.renderMarkdown(document);
    const buffer = Buffer.from(markdown, 'utf-8');
    return {
      format: 'markdown',
      fileName: `${sanitizedFileName}.md`,
      mimeType: 'text/markdown',
      buffer,
      byteLength: buffer.length,
      metadata: {
        sectionCount: document.sections?.length ?? 0,
        generatedAt: timestamp,
      },
    };
  }

  private renderMarkdown(document: CanonicalDocumentDefinition): string {
    if (document.rawMarkdown && (!document.sections || document.sections.length === 0)) {
      return document.rawMarkdown;
    }

    const lines: string[] = [];
    lines.push(`# ${document.title}`);
    lines.push('');

    if (document.description) {
      lines.push(`> ${document.description}`);
      lines.push('');
    }

    if (document.author || document.createdAt) {
      const metaParts: string[] = [];
      if (document.author) metaParts.push(`**Author:** ${document.author}`);
      if (document.createdAt) metaParts.push(`**Date:** ${document.createdAt}`);
      lines.push(metaParts.join(' | '));
      lines.push('');
    }

    if (document.sections) {
      for (const section of document.sections) {
        if (section.heading) {
          const level = Math.max(1, Math.min(section.level ?? 2, 6));
          lines.push(`${'#'.repeat(level)} ${section.heading}`);
          lines.push('');
        }

        if (section.paragraphs) {
          for (const p of section.paragraphs) {
            lines.push(p);
            lines.push('');
          }
        }

        if (section.bulletPoints && section.bulletPoints.length > 0) {
          for (const bp of section.bulletPoints) {
            lines.push(`- ${bp}`);
          }
          lines.push('');
        }

        if (section.codeBlocks) {
          for (const cb of section.codeBlocks) {
            lines.push(`\`\`\`${cb.language || ''}`);
            lines.push(cb.code);
            lines.push('```');
            lines.push('');
          }
        }

        if (section.tables) {
          for (const table of section.tables) {
            if (table.headers.length > 0) {
              lines.push(`| ${table.headers.join(' | ')} |`);
              lines.push(`| ${table.headers.map(() => '---').join(' | ')} |`);
              for (const row of table.rows) {
                lines.push(`| ${row.join(' | ')} |`);
              }
              lines.push('');
            }
          }
        }
      }
    }

    return lines.join('\n').trim();
  }

  private renderHtml(document: CanonicalDocumentDefinition): string {
    const md = this.renderMarkdown(document);
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${escapeXml(document.title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; max-width: 800px; margin: 40px auto; padding: 0 20px; color: #24292f; }
    h1, h2, h3 { border-bottom: 1px solid #d0d7de; padding-bottom: 0.3em; }
    table { border-collapse: collapse; width: 100%; margin: 16px 0; }
    th, td { border: 1px solid #d0d7de; padding: 8px 12px; text-align: left; }
    th { background: #f6f8fa; font-weight: 600; }
    pre { background: #f6f8fa; padding: 16px; border-radius: 6px; overflow-x: auto; }
    code { font-family: ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace; }
  </style>
</head>
<body>
  <div class="document-content">
    <pre>${escapeXml(md)}</pre>
  </div>
</body>
</html>`;
  }
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
