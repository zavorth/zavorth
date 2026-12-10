import { logger } from '../../../logger.js';
export type SupportedLspLanguage = 'typescript' | 'javascript' | 'python' | 'rust' | 'golang';

export type LspDiagnosticSeverity = 'ERROR' | 'WARNING' | 'INFORMATION' | 'HINT';

export interface LspPosition {
  readonly line: number;
  readonly character: number;
}

export interface LspRange {
  readonly start: LspPosition;
  readonly end: LspPosition;
}

export interface LspDiagnostic {
  readonly filePath: string;
  readonly range: LspRange;
  readonly severity: LspDiagnosticSeverity;
  readonly message: string;
  readonly code?: string | number;
  readonly source?: string;
}

export interface LspDefinitionResult {
  readonly targetFilePath: string;
  readonly targetRange: LspRange;
}

export interface LspHoverResult {
  readonly contentsMarkdown: string;
  readonly range?: LspRange;
}

export interface LspReferenceResult {
  readonly filePath: string;
  readonly range: LspRange;
}

export interface LspSymbolResult {
  readonly name: string;
  readonly kind: string;
  readonly filePath: string;
  readonly range: LspRange;
  readonly containerName?: string;
}

export type LspNavigationMethod = 'definition' | 'references' | 'symbols' | 'hover';

export interface LspServerDescriptor {
  readonly language: SupportedLspLanguage;
  readonly executable: string;
  readonly defaultArgs: readonly string[];
  readonly fileExtensions: readonly string[];
}

export class ZavorthLspBridgeService {
  private readonly serverCatalog: readonly LspServerDescriptor[] = [
    {
      language: 'typescript',
      executable: 'typescript-language-server',
      defaultArgs: ['--stdio'],
      fileExtensions: ['.ts', '.tsx', '.mts', '.cts'],
    },
    {
      language: 'javascript',
      executable: 'typescript-language-server',
      defaultArgs: ['--stdio'],
      fileExtensions: ['.js', '.jsx', '.mjs', '.cjs'],
    },
    {
      language: 'python',
      executable: 'pyright-langserver',
      defaultArgs: ['--stdio'],
      fileExtensions: ['.py', '.pyi'],
    },
    {
      language: 'rust',
      executable: 'rust-analyzer',
      defaultArgs: [],
      fileExtensions: ['.rs'],
    },
    {
      language: 'golang',
      executable: 'gopls',
      defaultArgs: [],
      fileExtensions: ['.go'],
    },
  ];

  public detectLanguageForFile(filePath: string): SupportedLspLanguage | null {
    const normalized = filePath.toLowerCase();
    for (const server of this.serverCatalog) {
      if (server.fileExtensions.some((ext) => normalized.endsWith(ext))) {
        return server.language;
      }
    }
    return null;
  }

  public getServerDescriptor(language: SupportedLspLanguage): LspServerDescriptor | null {
    return this.serverCatalog.find((s) => s.language === language) ?? null;
  }

  public formatJsonRpcMessage(payload: Record<string, unknown>): string {
    const content = JSON.stringify(payload);
    const byteLength = Buffer.byteLength(content, 'utf8');
    return `Content-Length: ${byteLength}\r\n\r\n${content}`;
  }

  public parseJsonRpcFrames(buffer: string): { frames: Array<Record<string, unknown>>; remaining: string } {
    const frames: Array<Record<string, unknown>> = [];
    let currentBuffer = buffer;

    while (currentBuffer.length > 0) {
      const headerEndIdx = currentBuffer.indexOf('\r\n\r\n');
      if (headerEndIdx < 0) {
        break;
      }

      const header = currentBuffer.substring(0, headerEndIdx);
      const lengthPrefix = 'Content-Length: ';
      const lengthLine = header.split('\r\n').find((l) => l.startsWith(lengthPrefix));

      if (!lengthLine) {
        break;
      }

      const lengthStr = lengthLine.substring(lengthPrefix.length).trim();
      const contentLength = parseInt(lengthStr, 10);

      if (isNaN(contentLength) || contentLength <= 0) {
        break;
      }

      const payloadStart = headerEndIdx + 4;
      const totalFrameSize = payloadStart + contentLength;

      if (currentBuffer.length < totalFrameSize) {
        break;
      }

      const payloadStr = currentBuffer.substring(payloadStart, totalFrameSize);
      try {
        const parsed = JSON.parse(payloadStr);
        frames.push(parsed);
      } catch (error) { logger.debug('Safe degrade on malformed JSON payload frame', error); }

      currentBuffer = currentBuffer.substring(totalFrameSize);
    }

    return { frames, remaining: currentBuffer };
  }

  public normalizeDiagnostics(
    filePath: string,
    rawDiagnostics: readonly Record<string, unknown>[]
  ): readonly LspDiagnostic[] {
    return rawDiagnostics.map((raw) => {
      const rawRange = (raw.range as Record<string, Record<string, number>>) || {};
      const start = rawRange.start || { line: 0, character: 0 };
      const end = rawRange.end || { line: 0, character: 0 };

      const rawSeverity = raw.severity as number | undefined;
      let severity: LspDiagnosticSeverity = 'INFORMATION';
      if (rawSeverity === 1) severity = 'ERROR';
      else if (rawSeverity === 2) severity = 'WARNING';
      else if (rawSeverity === 4) severity = 'HINT';

      return {
        filePath,
        range: {
          start: { line: start.line ?? 0, character: start.character ?? 0 },
          end: { line: end.line ?? 0, character: end.character ?? 0 },
        },
        severity,
        message: String(raw.message || 'Unknown diagnostic'),
        code: raw.code !== undefined ? String(raw.code) : undefined,
        source: raw.source ? String(raw.source) : undefined,
      };
    });
  }

  public formatDiagnosticsSummary(diagnostics: readonly LspDiagnostic[]): string {
    if (!diagnostics || diagnostics.length === 0) {
      return '\x1b[32m✔ LSP: 0 errors, clean file.\x1b[0m';
    }

    const errors = diagnostics.filter((d) => d.severity === 'ERROR');
    const warnings = diagnostics.filter((d) => d.severity === 'WARNING');

    const lines: string[] = [
      `\x1b[1mLSP Diagnostics\x1b[0m: \x1b[31m${errors.length} errors\x1b[0m, \x1b[33m${warnings.length} warnings\x1b[0m`,
    ];

    for (const d of diagnostics.slice(0, 10)) {
      const loc = `${d.range.start.line + 1}:${d.range.start.character + 1}`;
      const badge =
        d.severity === 'ERROR'
          ? '\x1b[31m[ERROR]\x1b[0m'
          : d.severity === 'WARNING'
          ? '\x1b[33m[WARN]\x1b[0m'
          : '\x1b[90m[INFO]\x1b[0m';
      lines.push(`  ${badge} ${loc} - ${d.message} (${d.source || 'lsp'})`);
    }

    if (diagnostics.length > 10) {
      lines.push(`  \x1b[90m... and ${diagnostics.length - 10} more diagnostics.\x1b[0m`);
    }

    return lines.join('\n');
  }

  private readonly baselines = new Map<string, readonly LspDiagnostic[]>();

  private diagnosticFingerprint(d: LspDiagnostic): string {
    return [
      d.filePath.replace(/\\/g, '/').toLowerCase(),
      d.range.start.line,
      d.range.start.character,
      d.severity,
      String(d.code ?? ''),
      d.message.trim(),
    ].join('|');
  }

  /** Snapshots pre-edit LSP diagnostics for a scope so post-edit diffs isolate newly introduced errors. */
  public snapshotBaseline(scopeId: string, diagnostics: readonly LspDiagnostic[]): void {
    this.baselines.set(scopeId, [...diagnostics]);
  }

  /** Computes the delta between the recorded baseline and current diagnostics. */
  public diffDiagnostics(
    scopeId: string,
    currentDiagnostics: readonly LspDiagnostic[],
  ): {
    readonly introduced: readonly LspDiagnostic[];
    readonly resolved: readonly LspDiagnostic[];
    readonly unchanged: readonly LspDiagnostic[];
  } {
    const baseline = this.baselines.get(scopeId) ?? [];
    const baselineSet = new Set(baseline.map((d) => this.diagnosticFingerprint(d)));
    const currentSet = new Set(currentDiagnostics.map((d) => this.diagnosticFingerprint(d)));

    const introduced: LspDiagnostic[] = [];
    const unchanged: LspDiagnostic[] = [];
    for (const diag of currentDiagnostics) {
      if (baselineSet.has(this.diagnosticFingerprint(diag))) {
        unchanged.push(diag);
      } else {
        introduced.push(diag);
      }
    }

    const resolved = baseline.filter((d) => !currentSet.has(this.diagnosticFingerprint(d)));
    return { introduced, resolved, unchanged };
  }

  /**
   * Builds a standards-compliant LSP JSON-RPC navigation request payload
   * (`textDocument/definition`, `textDocument/references`, `textDocument/documentSymbol`,
   * or `textDocument/hover`).
   */
  public buildNavigationRequest(input: {
    readonly id: number;
    readonly method: LspNavigationMethod;
    readonly filePath: string;
    readonly line?: number;
    readonly character?: number;
    readonly includeDeclaration?: boolean;
  }): Record<string, unknown> {
    const uri = input.filePath.startsWith('file://')
      ? input.filePath
      : `file://${input.filePath.replace(/\\/g, '/')}`;
    const position = {
      line: Math.max(0, input.line ?? 0),
      character: Math.max(0, input.character ?? 0),
    };

    switch (input.method) {
      case 'definition':
        return {
          jsonrpc: '2.0',
          id: input.id,
          method: 'textDocument/definition',
          params: { textDocument: { uri }, position },
        };
      case 'references':
        return {
          jsonrpc: '2.0',
          id: input.id,
          method: 'textDocument/references',
          params: {
            textDocument: { uri },
            position,
            context: { includeDeclaration: input.includeDeclaration ?? true },
          },
        };
      case 'symbols':
        return {
          jsonrpc: '2.0',
          id: input.id,
          method: 'textDocument/documentSymbol',
          params: { textDocument: { uri } },
        };
      case 'hover':
        return {
          jsonrpc: '2.0',
          id: input.id,
          method: 'textDocument/hover',
          params: { textDocument: { uri }, position },
        };
    }
  }

  public normalizeLocations(rawResult: unknown): readonly LspReferenceResult[] {
    const items = Array.isArray(rawResult) ? rawResult : rawResult ? [rawResult] : [];
    const results: LspReferenceResult[] = [];
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const rawUri = typeof rec.uri === 'string' ? rec.uri : typeof rec.targetUri === 'string' ? rec.targetUri : '';
      const rawRange = (rec.range ?? rec.targetSelectionRange ?? rec.targetRange) as
        | { readonly start?: { readonly line?: number; readonly character?: number }; readonly end?: { readonly line?: number; readonly character?: number } }
        | undefined;
      if (!rawUri) continue;
      results.push({
        filePath: rawUri.replace(/^file:\/\//i, ''),
        range: {
          start: { line: rawRange?.start?.line ?? 0, character: rawRange?.start?.character ?? 0 },
          end: { line: rawRange?.end?.line ?? 0, character: rawRange?.end?.character ?? 0 },
        },
      });
    }
    return results;
  }

  public normalizeSymbols(fallbackFilePath: string, rawResult: unknown): readonly LspSymbolResult[] {
    const items = Array.isArray(rawResult) ? rawResult : [];
    const out: LspSymbolResult[] = [];
    const visit = (node: unknown, containerName?: string) => {
      if (!node || typeof node !== 'object') return;
      const rec = node as Record<string, unknown>;
      const name = typeof rec.name === 'string' ? rec.name : '';
      const loc = rec.location as Record<string, unknown> | undefined;
      const rawUri = typeof loc?.uri === 'string' ? loc.uri : fallbackFilePath;
      const rawRange = (rec.selectionRange ?? rec.range ?? loc?.range) as
        | { readonly start?: { readonly line?: number; readonly character?: number }; readonly end?: { readonly line?: number; readonly character?: number } }
        | undefined;
      if (name) {
        out.push({
          name,
          kind: String(rec.kind ?? 'symbol'),
          filePath: rawUri.replace(/^file:\/\//i, ''),
          range: {
            start: { line: rawRange?.start?.line ?? 0, character: rawRange?.start?.character ?? 0 },
            end: { line: rawRange?.end?.line ?? 0, character: rawRange?.end?.character ?? 0 },
          },
          ...(containerName ? { containerName } : {}),
        });
      }
      if (Array.isArray(rec.children)) {
        for (const child of rec.children) {
          visit(child, name || containerName);
        }
      }
    };
    for (const item of items) {
      visit(item);
    }
    return out;
  }

  public normalizeHover(rawResult: unknown): LspHoverResult | null {
    if (!rawResult || typeof rawResult !== 'object') return null;
    const rec = rawResult as Record<string, unknown>;
    const contents = rec.contents;
    let markdown = '';
    if (typeof contents === 'string') {
      markdown = contents;
    } else if (contents && typeof contents === 'object' && !Array.isArray(contents)) {
      const obj = contents as Record<string, unknown>;
      if (typeof obj.value === 'string') markdown = obj.value;
    } else if (Array.isArray(contents)) {
      markdown = contents
        .map((c) => (typeof c === 'string' ? c : typeof (c as Record<string, unknown>)?.value === 'string' ? String((c as Record<string, unknown>).value) : ''))
        .filter(Boolean)
        .join('\n\n');
    }
    if (!markdown.trim()) return null;
    return { contentsMarkdown: markdown.trim() };
  }
}
