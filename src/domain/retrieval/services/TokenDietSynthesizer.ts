export interface SynthesizeOptions {
  url?: string;
  maxContentTokens?: number;
  includeLinks?: boolean;
  includeImages?: boolean;
}

export interface SynthesizedDietResult {
  title: string;
  markdown: string;
  rawByteLength: number;
  dietByteLength: number;
  estimatedRawTokens: number;
  estimatedDietTokens: number;
  compressionRatio: number;
}

export class TokenDietSynthesizer {
  private static readonly NOISE_TAGS = [
    'script',
    'style',
    'svg',
    'noscript',
    'iframe',
    'object',
    'embed',
    'form',
    'button',
    'dialog',
    'nav',
    'footer',
    'header',
    'aside',
  ];

  public static synthesize(html: string, options: SynthesizeOptions = {}): SynthesizedDietResult {
    const rawByteLength = Buffer.byteLength(html, 'utf8');
    const estimatedRawTokens = Math.max(1, Math.round(rawByteLength / 4));

    // 1. Strip comments
    let sanitized = html.replace(/<!--[\s\S]*?-->/g, '');

    // 2. Extract title
    let title = 'Untitled Document';
    const titleMatch = sanitized.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (titleMatch && titleMatch[1].trim()) {
      title = this.decodeHtmlEntities(titleMatch[1].trim().replace(/\s+/g, ' '));
    }

    // 3. Strip noise tags
    for (const tag of this.NOISE_TAGS) {
      const regex = new RegExp(`<${tag}[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi');
      sanitized = sanitized.replace(regex, '');
    }

    // 4. Prefer semantic containers: <article>, <main>, or [role="main"]
    const articleMatch = sanitized.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
    const mainMatch = sanitized.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
    const bodyMatch = sanitized.match(/<body[^>]*>([\s\S]*?)<\/body>/i);

    let contentToProcess = articleMatch
      ? articleMatch[1]
      : mainMatch
      ? mainMatch[1]
      : bodyMatch
      ? bodyMatch[1]
      : sanitized;

    // 5. Convert standard blocks to Markdown
    let md = this.convertHtmlToMarkdown(contentToProcess, options);

    // 6. Cleanup excessive whitespace and blank lines
    md = md
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    // 7. Enforce token diet ceiling if requested
    const maxTokens = options.maxContentTokens ?? 4000;
    const estimatedTokens = Math.max(1, Math.round(Buffer.byteLength(md, 'utf8') / 4));

    if (estimatedTokens > maxTokens) {
      const maxChars = maxTokens * 4;
      let truncated = md.slice(0, maxChars);
      const lastParagraph = truncated.lastIndexOf('\n\n');
      if (lastParagraph > maxChars * 0.7) {
        truncated = truncated.slice(0, lastParagraph);
      }
      md = truncated + '\n\n*(Content truncated by Token Diet Synthesizer ceiling)*';
    }

    const dietByteLength = Buffer.byteLength(md, 'utf8');
    const estimatedDietTokens = Math.max(1, Math.round(dietByteLength / 4));
    const compressionRatio = Number(
      Math.max(0, 1 - estimatedDietTokens / estimatedRawTokens).toFixed(2)
    );

    return {
      title,
      markdown: md,
      rawByteLength,
      dietByteLength,
      estimatedRawTokens,
      estimatedDietTokens,
      compressionRatio,
    };
  }

  private static convertHtmlToMarkdown(html: string, options: SynthesizeOptions): string {
    let out = html;

    // Code blocks <pre><code>...</code></pre>
    out = out.replace(/<pre[^>]*><code(?: class=["'](?:language-)?([a-zA-Z0-9_-]+)["'])?[^>]*>([\s\S]*?)<\/code><\/pre>/gi, (_match, lang, code) => {
      const cleanCode = this.decodeHtmlEntities(code).replace(/^\n+|\n+$/g, '');
      const language = lang || '';
      return `\n\n\`\`\`${language}\n${cleanCode}\n\`\`\`\n\n`;
    });

    // Inline code <code>...</code>
    out = out.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_match, code) => {
      return `\`${this.decodeHtmlEntities(code).trim()}\``;
    });

    // Headings h1 through h6
    out = out.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n\n# $1\n\n');
    out = out.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n\n## $1\n\n');
    out = out.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n\n### $1\n\n');
    out = out.replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, '\n\n#### $1\n\n');
    out = out.replace(/<h5[^>]*>([\s\S]*?)<\/h5>/gi, '\n\n##### $1\n\n');
    out = out.replace(/<h6[^>]*>([\s\S]*?)<\/h6>/gi, '\n\n###### $1\n\n');

    // Paragraphs <p>...</p>
    out = out.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '\n\n$1\n\n');

    // Blockquotes <blockquote>...</blockquote>
    out = out.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_match, quote) => {
      const lines = this.decodeHtmlEntities(quote).trim().split('\n');
      return '\n\n' + lines.map((l) => `> ${l.trim()}`).join('\n') + '\n\n';
    });

    // Lists <li>...</li>
    out = out.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n* $1');
    out = out.replace(/<\/?[ou]l[^>]*>/gi, '\n');

    // Formatting: strong, em, b, i
    out = out.replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, '**$1**');
    out = out.replace(/<(?:em|i)[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, '*$1*');

    // Links <a href="...">text</a>
    if (options.includeLinks !== false) {
      out = out.replace(/<a[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_match, href, text) => {
        const cleanText = text.replace(/<[^>]+>/g, '').trim();
        if (!cleanText || href.startsWith('javascript:') || href.startsWith('#')) {
          return cleanText;
        }
        return `[${cleanText}](${href})`;
      });
    } else {
      out = out.replace(/<a[^>]*>([\s\S]*?)<\/a>/gi, '$1');
    }

    // Tables simple parser
    out = out.replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (_match, tableContent) => {
      return '\n\n' + this.convertTableToMarkdown(tableContent) + '\n\n';
    });

    // Strip remaining tags
    out = out.replace(/<[^>]+>/g, ' ');

    // Decode entities
    return this.decodeHtmlEntities(out);
  }

  private static convertTableToMarkdown(tableHtml: string): string {
    const rows: string[][] = [];
    const rowMatches = tableHtml.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];

    for (const rowHtml of rowMatches) {
      const cellMatches = rowHtml.match(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi) || [];
      const cells = cellMatches.map((c) =>
        this.decodeHtmlEntities(c.replace(/<[^>]+>/g, '').trim())
      );
      if (cells.length > 0) {
        rows.push(cells);
      }
    }

    if (rows.length === 0) return '';

    const colCount = Math.max(...rows.map((r) => r.length));
    const normalizedRows = rows.map((r) => {
      while (r.length < colCount) r.push('');
      return r;
    });

    const header = normalizedRows[0];
    const separator = Array(colCount).fill('---');
    const dataRows = normalizedRows.slice(1);

    let tableMd = `| ${header.join(' | ')} |\n| ${separator.join(' | ')} |`;
    for (const r of dataRows) {
      tableMd += `\n| ${r.join(' | ')} |`;
    }

    return tableMd;
  }

  private static decodeHtmlEntities(text: string): string {
    return text
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
      .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
  }
}
