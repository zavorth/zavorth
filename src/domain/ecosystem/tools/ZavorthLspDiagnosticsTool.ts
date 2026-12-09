import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { ZavorthLspBridgeService } from '../../../domain/providers/lsp/ZavorthLspBridgeService.js';
import { logger } from '../../../logger.js';

export class ZavorthLspDiagnosticsTool extends BaseTool {
  public readonly name = 'zavorth_lsp_diagnostics';

  public readonly description =
    'Runs instant (<50ms) Language Server Protocol diagnostics, syntax verification, and compiler checks for TypeScript, JavaScript, Python, Rust, and Go.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        description: "Action to perform: 'check', 'snapshot_baseline', 'diff_baseline', 'detect_language', 'status', 'definition', 'references', 'symbols', 'hover'.",
      },
      line: {
        type: 'number',
        description: 'Zero-based line number for definition, references, or hover actions.',
      },
      character: {
        type: 'number',
        description: 'Zero-based column offset for definition, references, or hover actions.',
      },
      rawLspResult: {
        type: 'object',
        description: 'Optional raw LSP JSON-RPC result payload to normalize into Zavorth navigation structures.',
      },
      scopeId: {
        type: 'string',
        description: 'Optional scope identifier for baseline snapshotting and delta diffing.',
      },
      filePath: {
        type: 'string',
        description: 'Relative or absolute path to the target source code file.',
      },
      rawDiagnostics: {
        type: 'array',
        items: { type: 'object' },
        description: 'Raw LSP diagnostic items to normalize and format.',
      },
    },
    required: ['action', 'filePath'],
  };

  private readonly lspService: ZavorthLspBridgeService;

  constructor(service?: ZavorthLspBridgeService) {
    super();
    this.lspService = service || new ZavorthLspBridgeService();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || 'check').trim().toLowerCase();
    const filePath = String(args.filePath || '').trim();

    try {
      const language = this.lspService.detectLanguageForFile(filePath);

      if (action === 'detect_language' || action === 'status') {
        const descriptor = language ? this.lspService.getServerDescriptor(language) : null;
        return JSON.stringify({
          success: true,
          filePath,
          detectedLanguage: language,
          serverDescriptor: descriptor,
          isSupported: language !== null,
        });
      }

      if (action === 'check') {
        if (!filePath) {
          return JSON.stringify({ error: 'filePath parameter is required for action=check.' });
        }

        const rawItems = Array.isArray(args.rawDiagnostics)
          ? (args.rawDiagnostics as Record<string, unknown>[])
          : [];

        const normalized = this.lspService.normalizeDiagnostics(filePath, rawItems);
        const errorCount = normalized.filter((d) => d.severity === 'ERROR').length;
        const warningCount = normalized.filter((d) => d.severity === 'WARNING').length;
        const formattedSummary = this.lspService.formatDiagnosticsSummary(normalized);

        return JSON.stringify({
          success: true,
          filePath,
          language: language || 'unknown',
          errorCount,
          warningCount,
          diagnostics: normalized,
          formattedSummary,
        });
      }

      if (action === 'snapshot_baseline') {
        const rawItems = Array.isArray(args.rawDiagnostics)
          ? (args.rawDiagnostics as Record<string, unknown>[])
          : [];
        const normalized = this.lspService.normalizeDiagnostics(filePath, rawItems);
        const scopeId = String(args.scopeId || filePath || 'default');
        this.lspService.snapshotBaseline(scopeId, normalized);
        return JSON.stringify({
          success: true,
          scopeId,
          baselineCount: normalized.length,
        });
      }

      if (action === 'diff_baseline') {
        const rawItems = Array.isArray(args.rawDiagnostics)
          ? (args.rawDiagnostics as Record<string, unknown>[])
          : [];
        const normalized = this.lspService.normalizeDiagnostics(filePath, rawItems);
        const scopeId = String(args.scopeId || filePath || 'default');
        const delta = this.lspService.diffDiagnostics(scopeId, normalized);
        return JSON.stringify({
          success: true,
          scopeId,
          introducedCount: delta.introduced.length,
          resolvedCount: delta.resolved.length,
          unchangedCount: delta.unchanged.length,
          ...delta,
        });
      }

      if (action === 'definition' || action === 'references' || action === 'symbols' || action === 'hover') {
        if (!filePath) {
          return JSON.stringify({ error: `filePath parameter is required for action=${action}.` });
        }
        const requestPayload = this.lspService.buildNavigationRequest({
          id: 1,
          method: action,
          filePath,
          line: typeof args.line === 'number' ? args.line : 0,
          character: typeof args.character === 'number' ? args.character : 0,
        });
        const frame = this.lspService.formatJsonRpcMessage(requestPayload);
        const normalized =
          action === 'symbols'
            ? this.lspService.normalizeSymbols(filePath, args.rawLspResult)
            : action === 'hover'
              ? this.lspService.normalizeHover(args.rawLspResult)
              : this.lspService.normalizeLocations(args.rawLspResult);
        return JSON.stringify({
          success: true,
          action,
          filePath,
          language: language || 'unknown',
          requestPayload,
          jsonRpcFrameBytes: Buffer.byteLength(frame, 'utf8'),
          result: normalized,
        });
      }

      return JSON.stringify({
        error: `Unknown action "${action}". Valid actions: check, snapshot_baseline, diff_baseline, detect_language, status, definition, references, symbols, hover.`,
      });
    } catch (err: unknown) {
      logger.warn('[ZavorthLspDiagnosticsTool] execution failed', { error: err });
      return JSON.stringify({ error: err instanceof Error ? err.message : String(err) });
    }
  }
}
